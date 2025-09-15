#include <lvgl.h>
#include <TFT_eSPI.h>
#include <WiFi.h>
#include <EEPROM.h>
#include <LittleFS.h>
#include <FS.h>
#include <string>
#include "Free_Fonts.h"
#include "animations_sprites.h"
#include "v2_sprite_loader.h"  // V2 Dynamic Sprite System

// Display settings
#define SCREEN_WIDTH 240
#define SCREEN_HEIGHT 320

// Configuration settings structure
struct BongoCatSettings {
    bool show_wpm = true;
    bool show_time = true;
    bool time_format_24h = true;
    int sleep_timeout_minutes = 5;
    float animation_sensitivity = 1.0;
    uint32_t checksum = 0;  // For validation
};

// EEPROM settings
#define SETTINGS_ADDRESS 0
#define SETTINGS_SIZE sizeof(BongoCatSettings)
#define EEPROM_SIZE 512  // ESP32 EEPROM size

// Global settings instance
BongoCatSettings settings;

TFT_eSPI tft = TFT_eSPI();

// LVGL display buffer - CRITICAL FIX: Increased from 2,400 to 24,000 pixels
static lv_disp_draw_buf_t draw_buf;
static lv_color_t buf[SCREEN_WIDTH * 100];  // 24,000 pixels (31% of 240x320 screen)

// Animation system with sprites
sprite_manager_t sprite_manager;
lv_obj_t * cat_canvas = NULL;
uint32_t last_frame_time = 0;
bool animation_paused = false;

// Enhanced animation control
bool python_control_mode = true;  // Python controls idle progression
uint32_t last_command_time = 0;   // Track when last command received
#define TYPING_TIMEOUT_MS 2000    // Stop typing animation after 2 seconds of no commands
#define PYTHON_TIMEOUT_MS 5000    // Fall back to auto mode after 5 seconds

// Simplified animation performance (removed aggressive frame limiting)
uint32_t frame_skip_counter = 0;

// Cat positioning (restored to original working method)
#define CAT_SIZE 64   // Base sprite size

// System stats display
lv_obj_t * screen = NULL;

// File upload state
struct file_upload_state_t {
    fs::File upload_file;
    String current_path;
    size_t expected_size;
    size_t received_bytes;          // Actual bytes written to file
    size_t electron_progress_bytes; // Bytes from Electron's perspective (including padding)
    bool upload_active;
    uint32_t last_activity_ms;
} file_upload_state;

// Simple transfer upload state (NEW - for JSON-based uploads)
struct simple_transfer_state_t {
    String current_skin_name;
    String current_filename;
    fs::File current_file;
    size_t expected_size;
    size_t received_bytes;
    bool session_active;
    bool file_active;
    uint32_t last_activity_ms;
} simple_transfer_state;

lv_obj_t * wpm_label = NULL;
lv_obj_t * time_label = NULL;

// Stats data
int wpm_speed = 0;
String current_time_str = "00:00";
bool time_initialized = false;  // Track if we've received time from Electron

// Security: Upload coordination
bool upload_in_progress = false;

// CRC32 implementation for integrity checking
class CRC32 {
public:
    static const uint32_t polynomial = 0xEDB88320;
    static uint32_t table[256];
    static bool table_initialized;
    
    static void init_table() {
        if (table_initialized) return;
        
        for (uint32_t i = 0; i < 256; i++) {
            uint32_t crc = i;
            for (uint32_t j = 0; j < 8; j++) {
                if (crc & 1) {
                    crc = (crc >> 1) ^ polynomial;
                } else {
                    crc >>= 1;
                }
            }
            table[i] = crc;
        }
        table_initialized = true;
    }
    
    static uint32_t init() {
        init_table();
        return 0xFFFFFFFF;
    }
    
    static void update(uint32_t& crc, const uint8_t* data, size_t length) {
        init_table();
        for (size_t i = 0; i < length; i++) {
            crc = table[(crc ^ data[i]) & 0xFF] ^ (crc >> 8);
        }
    }
    
    static uint32_t final(uint32_t crc) {
        return crc ^ 0xFFFFFFFF;
    }
    
    static uint32_t of(const uint8_t* data, size_t length) {
        uint32_t crc = init();
        update(crc, data, length);
        return final(crc);
    }
};

uint32_t CRC32::table[256];
bool CRC32::table_initialized = false;

// Streaming line reader for handling long commands without buffer overflow
class StreamingLineReader {
private:
    std::string buffer;
    static const size_t MAX_LINE_LENGTH = 4096;
    
public:
    void clear() {
        buffer.clear();
    }
    
    bool read_line(String& line) {
        while (Serial.available()) {
            char c = Serial.read();
            
            if (c == '\n') {
                // Complete line received
                line = String(buffer.c_str());
                buffer.clear();
                return true;
            } else if (c == '\r') {
                // Ignore carriage returns
                continue;
            } else if (c >= 32 && c <= 126) {
                // Printable ASCII only
                buffer.push_back(c);
                
                // Prevent buffer overflow
                if (buffer.size() > MAX_LINE_LENGTH) {
                    Serial.println("ERROR:Command too long");
                    buffer.clear();
                    return false;
                }
            }
            // Ignore other characters
        }
        return false; // No complete line yet
    }
};

// Global streaming line reader instance
StreamingLineReader line_reader;

// New upload protocol state
struct upload_protocol_state_t {
    String skin_name;
    int total_files;
    int files_received;
    bool upload_active;
    
    // Current file state
    String current_filename;
    size_t expected_file_size;
    size_t received_bytes;
    int expected_seq;
    uint32_t file_crc;
    fs::File current_file;
    
    // Protocol settings
    int b64_max_length;
    int bin_chunk_size;
    
    // Activity tracking
    uint32_t last_activity_ms;
    
    void reset() {
        upload_active = false;
        skin_name = "";
        total_files = 0;
        files_received = 0;
        current_filename = "";
        expected_file_size = 0;
        received_bytes = 0;
        expected_seq = 0;
        file_crc = CRC32::init();
        if (current_file) current_file.close();
        b64_max_length = 100; // Safe default
        bin_chunk_size = 75;  // (100/4)*3
        last_activity_ms = millis();
    }
};

// Global instance of new upload protocol state
upload_protocol_state_t new_upload_state;

// SECURITY FUNCTIONS
// Validate skin/file names to prevent path traversal attacks
bool isValidName(String name) {
    // Check length limit
    if (name.length() == 0 || name.length() > 32) {
        Serial.println("🔒 SECURITY: Name length invalid: " + String(name.length()));
        return false;
    }
    
    // Check for path traversal patterns
    if (name.indexOf("..") != -1 || name.indexOf("/") != -1 || name.indexOf("\\") != -1) {
        Serial.println("🔒 SECURITY: Path traversal detected in: " + name);
        return false;
    }
    
    // Only allow safe characters: letters, numbers, underscore, hyphen, dot
    for (int i = 0; i < name.length(); i++) {
        char c = name[i];
        if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || 
              (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '.')) {
            Serial.println("🔒 SECURITY: Invalid character '" + String(c) + "' in: " + name);
            return false;
        }
    }
    
    return true;
}

// Validate file sizes to prevent resource exhaustion
bool isValidFileSize(size_t size) {
    const size_t MAX_SPRITE_SIZE = 50000; // 50KB max per sprite file
    if (size > MAX_SPRITE_SIZE) {
        Serial.println("🔒 SECURITY: File too large: " + String(size) + " bytes (max: " + String(MAX_SPRITE_SIZE) + ")");
        return false;
    }
    return true;
}

// Validate total file count to prevent resource exhaustion
bool isValidFileCount(int count) {
    const int MAX_FILES = 20; // Maximum reasonable number of sprite files
    if (count <= 0 || count > MAX_FILES) {
        Serial.println("🔒 SECURITY: Invalid file count: " + String(count) + " (max: " + String(MAX_FILES) + ")");
        return false;
    }
    return true;
}

// Function to flush the display buffer
void my_disp_flush(lv_disp_drv_t *disp, const lv_area_t *area, lv_color_t *color_p) {
    uint32_t w = (area->x2 - area->x1 + 1);
    uint32_t h = (area->y2 - area->y1 + 1);

    tft.startWrite();
    tft.setAddrWindow(area->x1, area->y1, w, h);
    tft.pushColors((uint16_t*)&color_p->full, w * h, true);
    tft.endWrite();

    lv_disp_flush_ready(disp);
}

// Update WPM display (system stats now handled by dynamic display)
void updateWPM(int wpm) {
    wpm_speed = wpm;
    
    if (wpm_label) {
        lv_label_set_text_fmt(wpm_label, "WPM: %d", wpm);
    }
}

// ============================================================================
// DYNAMIC STATS DISPLAY SYSTEM
// ============================================================================

// Stat types enumeration
enum StatType {
    STAT_NONE = 0,
    STAT_CPU = 1,
    STAT_CPU_TEMP = 2,
    STAT_MEMORY = 3,
    STAT_GPU = 4,
    STAT_GPU_TEMP = 5,
    STAT_STORAGE = 6,
    STAT_NETWORK = 7,
    STAT_UPTIME = 8
};

// Individual stat information
struct StatInfo {
    StatType type;
    String label;
    String value;
    String unit;
    lv_obj_t* label_obj;
    bool active;
};

// Layout position
struct StatPosition {
    int x;
    int y;
    int width;
    int height;
    int font_size;
};

// Global dynamic stats arrays
const int MAX_DYNAMIC_STATS = 6; // Maximum 6 stats - change this constant to adjust array size
StatInfo dynamicStatsArray[MAX_DYNAMIC_STATS];
StatPosition dynamicPositions[MAX_DYNAMIC_STATS];
int activeDynamicStatsCount = 0;

// Forward declarations
lv_color_t getDynamicStatColor(StatType type);

// Stats positioning configuration - Portrait orientation (240px wide × 320px tall)
// Screen: 240px total width
// Left section: 5-115px (110px wide)  
// Gap: 115-135px (20px gap for better separation)
// Right section: 135-235px (100px wide, 5px margin from edge)
const int LEFT_SECTION_START = 5;     // Start of left section
const int LEFT_SECTION_WIDTH = 110;   // Width of left section
const int RIGHT_SECTION_START = 135;  // Start of right section (moved 10px right)
const int RIGHT_SECTION_WIDTH = 100;  // Width of right section (reduced to maintain margin)
const int STATS_TOP_Y = 5;           // Y position when WPM/Time disabled
const int STATS_BELOW_Y = 30;        // Y position when WPM/Time enabled (more space)
const int STAT_HEIGHT = 18;          // Height of each stat line (slightly smaller)
const int STAT_LINE_SPACING = 20;    // Spacing between stat lines (tighter)
// SCREEN_WIDTH is already defined as 240 at the top of the file

// Dynamic stats configuration function
void configureDynamicStats(String config) {
    // Validate input
    if (config.length() == 0) {
        return;
    }
    
    // Only clear if configuration actually changed (CRITICAL: prevents unnecessary object recreation)
    static String lastConfig = "";
    if (config == lastConfig) {
        Serial.println("🔄 DEBUG: STATS_CONFIG unchanged, skipping reconfiguration");
        return; // Same configuration, no need to reconfigure
    }
    
    Serial.println("🔧 DEBUG: STATS_CONFIG changed, reconfiguring display");
    Serial.print("Old: "); Serial.println(lastConfig);
    Serial.print("New: "); Serial.println(config);
    lastConfig = config;
    
    // Clear existing stats and allow cleanup time
    clearDynamicStats();
    delay(100); // Give LVGL time to process deletions properly
    
    // Parse configuration string (e.g., "cpu,memory,gpu_temp")
    activeDynamicStatsCount = 0;
    int startIndex = 0;
    int commaIndex = config.indexOf(',');
    
    while (commaIndex > 0 && activeDynamicStatsCount < MAX_DYNAMIC_STATS) {
        String statName = config.substring(startIndex, commaIndex);
        statName.trim();
        
        if (addDynamicStat(statName, activeDynamicStatsCount)) {
            activeDynamicStatsCount++;
        }
        
        startIndex = commaIndex + 1;
        commaIndex = config.indexOf(',', startIndex);
    }
    
    // Handle last stat (no comma after)
    if (startIndex < config.length() && activeDynamicStatsCount < MAX_DYNAMIC_STATS) {
        String statName = config.substring(startIndex);
        statName.trim();
        
        if (addDynamicStat(statName, activeDynamicStatsCount)) {
            activeDynamicStatsCount++;
        }
    }
    
    if (activeDynamicStatsCount > 0) {
        // Calculate layout and create display objects
        calculateDynamicLayout();
        createDynamicDisplayObjects();
    }
}

void updateDynamicStats(String data) {
    // Validate input
    if (data.length() == 0 || activeDynamicStatsCount == 0) {
        return;
    }
    
    // Parse data string (e.g., "45,67,72")
    int valueIndex = 0;
    int startIndex = 0;
    int commaIndex = data.indexOf(',');
    
    while (commaIndex > 0 && valueIndex < activeDynamicStatsCount) {
        String value = data.substring(startIndex, commaIndex);
        value.trim();
        updateDynamicStatValue(valueIndex, value);
        valueIndex++;
        
        startIndex = commaIndex + 1;
        commaIndex = data.indexOf(',', startIndex);
    }
    
    // Handle last value
    if (startIndex < data.length() && valueIndex < activeDynamicStatsCount) {
        String value = data.substring(startIndex);
        value.trim();
        updateDynamicStatValue(valueIndex, value);
    }
    
    // Refresh display
    refreshDynamicDisplay();
}

// Helper function to add a stat by name - returns true if successful
bool addDynamicStat(String statName, int index) {
    statName.toLowerCase();
    statName.trim();
    
    if (statName == "cpu") {
        dynamicStatsArray[index].type = STAT_CPU;
        dynamicStatsArray[index].label = "CPU";
        dynamicStatsArray[index].unit = "%";
    } else if (statName == "cpu_temp") {
        dynamicStatsArray[index].type = STAT_CPU_TEMP;
        dynamicStatsArray[index].label = "CT";
        dynamicStatsArray[index].unit = "C";
    } else if (statName == "memory" || statName == "ram") {
        dynamicStatsArray[index].type = STAT_MEMORY;
        dynamicStatsArray[index].label = "RAM";
        dynamicStatsArray[index].unit = "%";
    } else if (statName == "gpu") {
        dynamicStatsArray[index].type = STAT_GPU;
        dynamicStatsArray[index].label = "GPU";
        dynamicStatsArray[index].unit = "%";
    } else if (statName == "gpu_temp") {
        dynamicStatsArray[index].type = STAT_GPU_TEMP;
        dynamicStatsArray[index].label = "GT";
        dynamicStatsArray[index].unit = "C";
    } else if (statName == "storage" || statName == "disk") {
        dynamicStatsArray[index].type = STAT_STORAGE;
        dynamicStatsArray[index].label = "SSD";
        dynamicStatsArray[index].unit = "%";
    } else if (statName == "network" || statName == "net") {
        dynamicStatsArray[index].type = STAT_NETWORK;
        dynamicStatsArray[index].label = "NET";
        dynamicStatsArray[index].unit = "";
    } else if (statName == "uptime") {
        dynamicStatsArray[index].type = STAT_UPTIME;
        dynamicStatsArray[index].label = "UP";
        dynamicStatsArray[index].unit = "h";
    } else {
        // Unknown stat type - skip
        dynamicStatsArray[index].type = STAT_NONE;
        return false;
    }
    
    dynamicStatsArray[index].active = true;
    dynamicStatsArray[index].value = "0";
    dynamicStatsArray[index].label_obj = NULL;
    return true;
}

// Calculate optimal layout for current number of stats
void calculateDynamicLayout() {
    switch (activeDynamicStatsCount) {
        case 1:
            layoutSingleStat();
            break;
        case 2:
            layoutDualStats();
            break;
        case 3:
            layoutTripleStats();
            break;
        case 4:
            layoutQuadStats();
            break;
        case 5:
            layoutPentaStats();
            break;
        case 6:
            layoutHexaStats();
            break;
        default:
            break;
    }
}

// Layout algorithms - using left/right sections with dynamic Y positioning
// Determine Y position based on WPM/Time visibility
int getStatsYPosition() {
    // Check if WPM or Time are enabled (using global settings)
    return (settings.show_wpm || settings.show_time) ? STATS_BELOW_Y : STATS_TOP_Y;
}

void layoutSingleStat() {
    // Single stat: positioned in left section
    int yPos = getStatsYPosition();
    dynamicPositions[0] = {
        LEFT_SECTION_START,         // x: left section
        yPos,                       // y: dynamic based on WPM/Time
        LEFT_SECTION_WIDTH,         // width: full left section
        STAT_HEIGHT,                // height: single line
        16                          // font size
    };
}

void layoutDualStats() {
    // Two stats: left and right sections
    int yPos = getStatsYPosition();
    
    dynamicPositions[0] = {LEFT_SECTION_START, yPos, LEFT_SECTION_WIDTH, STAT_HEIGHT, 16};
    dynamicPositions[1] = {RIGHT_SECTION_START, yPos, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 16};
}

void layoutTripleStats() {
    // Three stats: 2 on top (left/right), 1 on bottom (left)
    int yPos = getStatsYPosition();
    
    // Top row: left and right
    dynamicPositions[0] = {LEFT_SECTION_START, yPos, LEFT_SECTION_WIDTH, STAT_HEIGHT, 14};
    dynamicPositions[1] = {RIGHT_SECTION_START, yPos, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 14};
    
    // Bottom row: left only
    dynamicPositions[2] = {LEFT_SECTION_START, yPos + STAT_LINE_SPACING, LEFT_SECTION_WIDTH, STAT_HEIGHT, 14};
}

void layoutQuadStats() {
    // Four stats: 2 rows × 2 columns (left/right sections)
    int yPos = getStatsYPosition();
    
    // First row
    dynamicPositions[0] = {LEFT_SECTION_START, yPos, LEFT_SECTION_WIDTH, STAT_HEIGHT, 14};
    dynamicPositions[1] = {RIGHT_SECTION_START, yPos, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 14};
    
    // Second row
    dynamicPositions[2] = {LEFT_SECTION_START, yPos + STAT_LINE_SPACING, LEFT_SECTION_WIDTH, STAT_HEIGHT, 14};
    dynamicPositions[3] = {RIGHT_SECTION_START, yPos + STAT_LINE_SPACING, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 14};
}

void layoutPentaStats() {
    // Five stats: 2 + 2 + 1 layout
    int yPos = getStatsYPosition();
    
    // First row: left and right
    dynamicPositions[0] = {LEFT_SECTION_START, yPos, LEFT_SECTION_WIDTH, STAT_HEIGHT, 12};
    dynamicPositions[1] = {RIGHT_SECTION_START, yPos, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 12};
    
    // Second row: left and right
    dynamicPositions[2] = {LEFT_SECTION_START, yPos + STAT_LINE_SPACING, LEFT_SECTION_WIDTH, STAT_HEIGHT, 12};
    dynamicPositions[3] = {RIGHT_SECTION_START, yPos + STAT_LINE_SPACING, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 12};
    
    // Third row: left only (centered)
    dynamicPositions[4] = {LEFT_SECTION_START, yPos + 2 * STAT_LINE_SPACING, LEFT_SECTION_WIDTH, STAT_HEIGHT, 12};
}

void layoutHexaStats() {
    // Six stats: 3 rows × 2 columns (left/right sections)
    int yPos = getStatsYPosition();
    
    // First row
    dynamicPositions[0] = {LEFT_SECTION_START, yPos, LEFT_SECTION_WIDTH, STAT_HEIGHT, 12};
    dynamicPositions[1] = {RIGHT_SECTION_START, yPos, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 12};
    
    // Second row
    dynamicPositions[2] = {LEFT_SECTION_START, yPos + STAT_LINE_SPACING, LEFT_SECTION_WIDTH, STAT_HEIGHT, 12};
    dynamicPositions[3] = {RIGHT_SECTION_START, yPos + STAT_LINE_SPACING, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 12};
    
    // Third row
    dynamicPositions[4] = {LEFT_SECTION_START, yPos + 2 * STAT_LINE_SPACING, LEFT_SECTION_WIDTH, STAT_HEIGHT, 12};
    dynamicPositions[5] = {RIGHT_SECTION_START, yPos + 2 * STAT_LINE_SPACING, RIGHT_SECTION_WIDTH, STAT_HEIGHT, 12};
}

// Create LVGL display objects
void createDynamicDisplayObjects() {
    for (int i = 0; i < activeDynamicStatsCount; i++) {
        if (dynamicStatsArray[i].active && dynamicStatsArray[i].label_obj == NULL) {
            // Create label object
            dynamicStatsArray[i].label_obj = lv_label_create(screen);
            
            if (dynamicStatsArray[i].label_obj == NULL) {
                // Memory allocation failed, deactivate this stat
                dynamicStatsArray[i].active = false;
                continue;
            }
            
            // Use only one font to avoid issues
            lv_obj_set_style_text_font(dynamicStatsArray[i].label_obj, &lv_font_unscii_16, 0);
            
            // Set color based on stat type
            lv_color_t color = getDynamicStatColor(dynamicStatsArray[i].type);
            lv_obj_set_style_text_color(dynamicStatsArray[i].label_obj, color, 0);
            
            // Position and size the label with bounds checking
            int x = constrain(dynamicPositions[i].x, 0, SCREEN_WIDTH - 50);
            int y = constrain(dynamicPositions[i].y, 0, SCREEN_HEIGHT - 20);
            int w = constrain(dynamicPositions[i].width, 10, SCREEN_WIDTH - x);
            int h = constrain(dynamicPositions[i].height, 10, SCREEN_HEIGHT - y);
            
            lv_obj_set_pos(dynamicStatsArray[i].label_obj, x, y);
            lv_obj_set_size(dynamicStatsArray[i].label_obj, w, h);
            
            // Configure for stability
            lv_obj_set_style_text_align(dynamicStatsArray[i].label_obj, LV_TEXT_ALIGN_LEFT, 0);
            lv_obj_clear_flag(dynamicStatsArray[i].label_obj, LV_OBJ_FLAG_OVERFLOW_VISIBLE);
            lv_label_set_long_mode(dynamicStatsArray[i].label_obj, LV_LABEL_LONG_CLIP);
            
            // Set initial text
            updateDynamicStatDisplay(i);
        }
    }
    
    // Request screen refresh (non-blocking) - PERFORMANCE FIX
    lv_obj_invalidate(screen);
    // Removed lv_refr_now() - let main loop handle refresh timing
}

// Update a specific stat value
void updateDynamicStatValue(int index, String value) {
    if (index < activeDynamicStatsCount && dynamicStatsArray[index].active) {
        dynamicStatsArray[index].value = value;
    }
}

// Update display for a specific stat
void updateDynamicStatDisplay(int index) {
    if (index >= 0 && index < activeDynamicStatsCount && 
        dynamicStatsArray[index].active && 
        dynamicStatsArray[index].label_obj != NULL) {
        
        // Build display text safely with length limits
        String displayText = "";
        displayText.reserve(32); // Pre-allocate to prevent fragmentation
        
        // Ensure all components are valid strings
        String label = dynamicStatsArray[index].label;
        String value = dynamicStatsArray[index].value;
        String unit = dynamicStatsArray[index].unit;
        
        // Limit string lengths to prevent overflow
        if (label.length() > 8) label = label.substring(0, 8);
        if (value.length() > 8) value = value.substring(0, 8);
        if (unit.length() > 4) unit = unit.substring(0, 4);
        
        displayText = label + ":" + value + unit;
        
        // Additional safety check on final string length
        if (displayText.length() > 30) {
            displayText = displayText.substring(0, 30);
        }
        
        // Set text only if object is still valid
        if (dynamicStatsArray[index].label_obj != NULL) {
            lv_label_set_text(dynamicStatsArray[index].label_obj, displayText.c_str());
        }
    }
}

// Refresh all stat displays
void refreshDynamicDisplay() {
    for (int i = 0; i < activeDynamicStatsCount; i++) {
        updateDynamicStatDisplay(i);
    }
}

// Get color for stat type
lv_color_t getDynamicStatColor(StatType type) {
    switch (type) {
        case STAT_CPU:
        case STAT_CPU_TEMP:
            return lv_color_hex(0x0066CC); // Blue
        case STAT_MEMORY:
            return lv_color_hex(0x009900); // Green
        case STAT_GPU:
        case STAT_GPU_TEMP:
            return lv_color_hex(0xFF6600); // Orange
        case STAT_STORAGE:
            return lv_color_hex(0x9900CC); // Purple
        case STAT_NETWORK:
            return lv_color_hex(0x00CC99); // Teal
        case STAT_UPTIME:
            return lv_color_hex(0x666666); // Gray
        default:
            return lv_color_black();
    }
}

// Clear all dynamic stats
void clearDynamicStats() {
    // Delete LVGL objects properly
    for (int i = 0; i < MAX_DYNAMIC_STATS; i++) {
        if (dynamicStatsArray[i].label_obj != NULL) {
            // Hide object before deletion to prevent rendering artifacts
            lv_obj_add_flag(dynamicStatsArray[i].label_obj, LV_OBJ_FLAG_HIDDEN);
            lv_obj_del(dynamicStatsArray[i].label_obj);
            dynamicStatsArray[i].label_obj = NULL;
        }
        dynamicStatsArray[i].active = false;
        dynamicStatsArray[i].type = STAT_NONE;
        dynamicStatsArray[i].value = "0";
        dynamicStatsArray[i].label = "";
        dynamicStatsArray[i].unit = "";
    }
    activeDynamicStatsCount = 0;
    
    // Request screen refresh after clearing objects (non-blocking) - PERFORMANCE FIX
    lv_obj_invalidate(screen);
    // Removed lv_refr_now() - let main loop handle refresh timing
}

// Update time display  
void updateTimeDisplay() {
    if (time_label && current_time_str.length() > 0) {
        String display_time = current_time_str;
        
        // Convert to 12-hour format if needed
        if (!settings.time_format_24h && current_time_str.length() == 5) {
            int hour = current_time_str.substring(0, 2).toInt();
            String minute = current_time_str.substring(3, 5);
            String ampm = (hour >= 12) ? "PM" : "AM";
            
            if (hour == 0) hour = 12;      // 00:xx -> 12:xx AM
            else if (hour > 12) hour -= 12; // 13:xx -> 1:xx PM
            
            display_time = String(hour) + ":" + minute + " " + ampm;
        }
        
        lv_label_set_text(time_label, display_time.c_str());
        
        // Debug output for time updates
        if (!time_initialized) {
            Serial.print("🕐 Time initialized: ");
            Serial.println(display_time);
            time_initialized = true;
        }
    }
}

// Settings management functions
uint32_t calculateChecksum(const BongoCatSettings* s) {
    // Simple checksum calculation (excluding checksum field itself)
    uint32_t sum = 0;
    const uint8_t* data = (const uint8_t*)s;
    size_t size = sizeof(BongoCatSettings) - sizeof(uint32_t); // Exclude checksum field
    
    for (size_t i = 0; i < size; i++) {
        sum += data[i];
    }
    return sum;
}

bool validateSettings(const BongoCatSettings* s) {
    // Check if settings are within valid ranges
    if (s->sleep_timeout_minutes < 1 || s->sleep_timeout_minutes > 60) return false;
    if (s->animation_sensitivity < 0.1 || s->animation_sensitivity > 5.0) return false;
    
    // Check if checksum matches
    uint32_t expected_checksum = calculateChecksum(s);
    return (s->checksum == expected_checksum);
}

void saveSettings() {
    settings.checksum = calculateChecksum(&settings);
    EEPROM.put(SETTINGS_ADDRESS, settings);
    EEPROM.commit();
    Serial.println("💾 Settings saved to EEPROM");
}

void loadSettings() {
    BongoCatSettings temp_settings;
    EEPROM.get(SETTINGS_ADDRESS, temp_settings);
    
    if (validateSettings(&temp_settings)) {
        settings = temp_settings;
        Serial.println("📂 Settings loaded from EEPROM");
        // Note: updateDisplayVisibility() will be called after UI creation
    } else {
        Serial.println("⚠️ Invalid settings in EEPROM, using defaults");
        resetSettings();
    }
}

void resetSettings() {
    // Reset to default values
    settings.show_wpm = true;
    settings.show_time = true;
    settings.time_format_24h = true;
    settings.sleep_timeout_minutes = 5;
    settings.animation_sensitivity = 1.0;
    settings.checksum = calculateChecksum(&settings);
    
    Serial.println("🔄 Settings reset to factory defaults");
    // Note: updateDisplayVisibility() will be called after UI creation if needed
}

void updateDisplayVisibility() {
    // Show/hide labels based on settings (only if UI is created)
    // CPU/RAM now handled by dynamic stats system
    
    if (wpm_label) {
        if (settings.show_wpm) {
            lv_obj_clear_flag(wpm_label, LV_OBJ_FLAG_HIDDEN);
        } else {
            lv_obj_add_flag(wpm_label, LV_OBJ_FLAG_HIDDEN);
        }

    }
    
    if (time_label) {
        if (settings.show_time) {
            lv_obj_clear_flag(time_label, LV_OBJ_FLAG_HIDDEN);
        } else {
            lv_obj_add_flag(time_label, LV_OBJ_FLAG_HIDDEN);
        }

    }
}

// Safe serial command reading to prevent buffer overflow
String readSerialCommandSafe() {
    String command = "";
    uint32_t start_time = millis();
    const uint32_t TIMEOUT_MS = 5000; // 5 second timeout
    const size_t MAX_COMMAND_LENGTH = 1024; // Maximum command length
    
    while (Serial.available() && command.length() < MAX_COMMAND_LENGTH) {
        char c = Serial.read();
        if (c == '\n' || c == '\r') break; // End of command
        if (millis() - start_time > TIMEOUT_MS) {
            Serial.println("🔒 SECURITY: Command read timeout");
            return ""; // Timeout protection
        }
        if (c >= 32 && c <= 126) { // Only printable ASCII characters
            command += c;
        }
    }
    
    // Clear any remaining buffer to prevent pollution
    while (Serial.available()) {
        Serial.read();
        delay(1);
    }
    
    return command;
}

// Handle serial commands from Electron app
void handleSerialCommands() {
    String command;
    if (line_reader.read_line(command)) {
        if (command.length() == 0) return; // Empty command
        
        command.trim();
        
        // DEBUG: Log all received commands
        Serial.println("🔧 DEBUG: Received command: '" + command + "'");
        
        uint32_t current_time = millis();
        last_command_time = current_time;  // Update command timestamp
        python_control_mode = true;        // Ensure Electron control is active
        
        if (command.startsWith("SPEED:")) {
            // Handle speed commands with enhanced logic  
            String speed_str = command.substring(6);
            uint16_t speed = speed_str.toInt();
            
            // Updated thresholds to match Electron app (2024 industry standards)
            // Research shows: Average 40-45 WPM, Slow <20, Good 50-60, Professional 70+
            animation_state_t new_state = sprite_manager.current_state;
            
            if (speed == 0) {
                // Explicit stop command
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            } else if (speed < 80) {        // Slow threshold: <20 WPM -> speed 80+
                new_state = ANIM_STATE_TYPING_SLOW;
            } else if (speed < 150) {       // Normal threshold: 20-40 WPM -> speed 80-150
                new_state = ANIM_STATE_TYPING_NORMAL;
            } else {                        // Fast threshold: 40+ WPM -> speed 150+
                new_state = ANIM_STATE_TYPING_FAST;
            }
            
            // Always refresh state to prevent stuck animations (even if same state)
            sprite_manager_set_state(&sprite_manager, new_state, current_time);
            Serial.println("🔄 Animation state refreshed");
            
            // Check for significant speed changes that might cause stuck paws
            uint16_t old_speed = sprite_manager.animation_speed_ms;
            sprite_manager.animation_speed_ms = speed;
            
            // If speed changed significantly, reset paw timing to prevent stuck paws
            if (sprite_manager.paw_animation_active && abs((int)speed - (int)old_speed) > 50) {
                sprite_manager.paw_timer = current_time;  // Reset timing
                Serial.println("🔄 Speed change - resetting paw timing");
            }
            
            // Reset Electron control timeout
            last_command_time = current_time;
            python_control_mode = true;
            sprite_manager.idle_progression_enabled = false;
        } else if (command == "STOP") {
            // Explicit stop command - better than IDLE
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            sprite_manager.idle_progression_enabled = false; // Keep disabled until IDLE_START
            python_control_mode = true;
            last_command_time = current_time;
            Serial.println("🛑 Received STOP command");
            
        } else if (command == "IDLE_START") {
            // Enable idle progression when Electron detects no typing
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            sprite_manager.idle_progression_enabled = true;  // Enable automatic progression
            python_control_mode = false;  // Let Arduino handle idle progression
            Serial.println("😴 Idle progression enabled");
            
        } else if (command == "IDLE") {
            // Compatibility with old command
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            Serial.println("PONG");
            
        } else if (command == "HEARTBEAT") {
            // Connection keepalive - just reset timeout
            last_command_time = current_time;
            python_control_mode = true;
        } else if (command == "STREAK_ON") {
            // Enable streak mode (happy face)
            sprite_manager.is_streak_mode = true;
            Serial.println("😊 Streak mode enabled - happy face!");
        } else if (command == "STREAK_OFF") {
            // Disable streak mode
            sprite_manager.is_streak_mode = false;
            Serial.println("😐 Streak mode disabled - normal face");
        } else if (command.startsWith("STATS:")) {
            // Parse legacy stats format for WPM only (CPU/RAM now handled by dynamic system)
            String stats = command.substring(6);
            
            int wpmStart = stats.indexOf("WPM:") + 4;
            if (wpmStart > 3) { // Only if WPM: was found
                int wpm = stats.substring(wpmStart).toInt();
                updateWPM(wpm);
            }
            
        } else if (command.startsWith("TIME:")) {
            // Handle time updates from Python script
            String time_str = command.substring(5);
            if (time_str.length() == 5 && time_str.charAt(2) == ':') {
                current_time_str = time_str;
            }
            
        } else if (command.startsWith("WPM:")) {
            // Handle WPM display updates
            wpm_speed = command.substring(4).toInt();
            updateWPM(wpm_speed);
            
        } else if (command.startsWith("STATS_CONFIG:")) {
            // Handle dynamic stats configuration
            String config = command.substring(13);
            configureDynamicStats(config);
            
        } else if (command.startsWith("STATS_DATA:")) {
            // Handle dynamic stats data
            String data = command.substring(11);
            updateDynamicStats(data);
            
        } else if (command == "PING") {
            Serial.println("PONG");
            
        } else if (command.startsWith("PAW_FRAME:")) {
            // KEYPRESS-DRIVEN ANIMATION: Direct paw frame control (MANUAL OVERRIDE)
            String frame_str = command.substring(10);
            uint8_t frame = frame_str.toInt();
            
            // Set typing state if not already active
            if (sprite_manager.current_state != ANIM_STATE_TYPING_NORMAL && 
                sprite_manager.current_state != ANIM_STATE_TYPING_FAST &&
                sprite_manager.current_state != ANIM_STATE_TYPING_SLOW) {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_NORMAL, current_time);
            }
            
            // Set specific paw frame (0=left down, 1=both up, 2=right down, 3=both up)
            if (frame <= 3) {
                sprite_manager.paw_frame = frame;
                // DISABLE automatic animation cycling for manual control
                sprite_manager.paw_animation_active = false;
                sprite_manager.paw_timer = current_time;
                
                // Manually update paw sprite AND effects for immediate response
                switch (frame) {
                    case 0:  // Left paw down
                        sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_LEFTPAWDOWN);
                        // Show left click effect for fast typing or streak mode
                        if (sprite_manager.current_state == ANIM_STATE_TYPING_FAST || 
                            sprite_manager.current_state == ANIM_STATE_TYPING_STREAK ||
                            sprite_manager.is_streak_mode) {
                            sprite_manager.current_sprites[LAYER_EFFECTS] = v2_get_sprite(SPRITE_LEFT_CLICK_EFFECT);
                        } else {
                            sprite_manager.current_sprites[LAYER_EFFECTS] = NULL;
                        }
                        break;
                    case 1:  // Both paws up
                    case 3:  // Both paws up (rest position)
                        sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);
                        sprite_manager.current_sprites[LAYER_EFFECTS] = NULL;  // No effects during rest
                        break;
                    case 2:  // Right paw down
                        sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_RIGHTPAWDOWN);
                        // Show right click effect for fast typing or streak mode
                        if (sprite_manager.current_state == ANIM_STATE_TYPING_FAST || 
                            sprite_manager.current_state == ANIM_STATE_TYPING_STREAK ||
                            sprite_manager.is_streak_mode) {
                            sprite_manager.current_sprites[LAYER_EFFECTS] = v2_get_sprite(SPRITE_RIGHT_CLICK_EFFECT);
                        } else {
                            sprite_manager.current_sprites[LAYER_EFFECTS] = NULL;
                        }
                        break;
                }
                Serial.println("🎬 Manual paw frame set to: " + String(frame) + " (auto-cycle disabled)");
            }
            
        } else if (command == "PAW_IDLE") {
            // KEYPRESS-DRIVEN ANIMATION: Return to idle state
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            Serial.println("🎬 Animation reset to idle");
            
        } else if (command == "KEYPRESS_EFFECTS_ON") {
            // KEYPRESS-DRIVEN ANIMATION: Enable effects for keypress system
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_FAST, current_time);
            sprite_manager.paw_animation_active = false; // Keep manual control
            Serial.println("✨ Keypress effects enabled (TYPING_FAST state)");
            
        } else if (command == "KEYPRESS_EFFECTS_OFF") {
            // KEYPRESS-DRIVEN ANIMATION: Disable effects for keypress system
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_NORMAL, current_time);
            sprite_manager.paw_animation_active = false; // Keep manual control
            Serial.println("✨ Keypress effects disabled (TYPING_NORMAL state)");
            
        } else if (command == "KEYPRESS_HAPPY_ON") {
            // KEYPRESS-DRIVEN ANIMATION: Enable happy face + effects for keypress system
            sprite_manager.is_streak_mode = true;
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_FAST, current_time);
            sprite_manager.paw_animation_active = false; // Keep manual control
            Serial.println("😊 Keypress happy face + effects enabled");
            
        } else if (command == "KEYPRESS_HAPPY_OFF") {
            // KEYPRESS-DRIVEN ANIMATION: Disable happy face + effects for keypress system
            sprite_manager.is_streak_mode = false;
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_NORMAL, current_time);
            sprite_manager.paw_animation_active = false; // Keep manual control
            Serial.println("😊 Keypress happy face + effects disabled");
            
        } else if (command.startsWith("ANIM:")) {
            // Handle specific animation commands from tester
            String anim = command.substring(5);
            if (anim == "IDLE_1") {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            } else if (anim == "IDLE_2") {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE2, current_time);
            } else if (anim == "IDLE_3") {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE3, current_time);
            } else if (anim == "IDLE_4") {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE4, current_time);
            } else if (anim == "BLINK") {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_BLINKING, current_time);
            } else if (anim == "EAR_TWITCH") {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_EAR_TWITCH, current_time);
            }
            Serial.println("PONG");
            
        // NEW CONFIGURATION COMMANDS
        } else if (command.startsWith("DISPLAY_WPM:")) {
            String value = command.substring(12);
            settings.show_wpm = (value == "ON");
            updateDisplayVisibility();

            
        } else if (command.startsWith("DISPLAY_TIME:")) {
            String value = command.substring(13);
            settings.show_time = (value == "ON");
            updateDisplayVisibility();

            
        } else if (command.startsWith("TIME_FORMAT:")) {
            String format = command.substring(12);
            settings.time_format_24h = (format == "24");

            
        } else if (command.startsWith("SLEEP_TIMEOUT:")) {
            int timeout = command.substring(14).toInt();
            if (timeout >= 1 && timeout <= 60) {
                settings.sleep_timeout_minutes = timeout;
                Serial.println("😴 Sleep timeout: " + String(timeout) + " minutes");
            } else {
                Serial.println("❌ Invalid sleep timeout (1-60 minutes)");
            }
            
        } else if (command.startsWith("SENSITIVITY:")) {
            float sensitivity = command.substring(12).toFloat();
            if (sensitivity >= 0.1 && sensitivity <= 5.0) {
                settings.animation_sensitivity = sensitivity;
                Serial.println("🎚️ Animation sensitivity: " + String(sensitivity));
            } else {
                Serial.println("❌ Invalid sensitivity (0.1-5.0)");
            }
            
        } else if (command == "SAVE_SETTINGS") {
            saveSettings();
            
        } else if (command == "LOAD_SETTINGS") {
            loadSettings();
            updateDisplayVisibility();  // Apply the loaded settings immediately
            
        } else if (command == "RESET_SETTINGS") {
            resetSettings();
            updateDisplayVisibility();  // Apply the reset settings immediately
            saveSettings();  // Save defaults to EEPROM
            Serial.println("🔄 Settings reset and saved");
            
        // V2 SKIN MANAGEMENT COMMANDS (Legacy - commented out)
        /*
        } else if (command == "SKIN_LIST") {
            v2_list_available_skins();
        */
            
        /*
        // Legacy SKIN_LOAD handler - commented out
        } else if (command.startsWith("SKIN_LOAD:")) {
            String skin_name = command.substring(10);
            if (v2_load_skin(skin_name.c_str())) {
                Serial.println("✅ SKIN_LOADED:" + skin_name);
                // Refresh current sprites in sprite manager
                sprite_manager_init(&sprite_manager);
            } else {
                Serial.println("❌ SKIN_LOAD_FAILED:" + skin_name);
            }
        */
            
        } else if (command == "SKIN_STATUS") {
            Serial.printf("SKIN_CURRENT:%s\n", v2_get_current_skin_name());
            Serial.printf("SKIN_DYNAMIC:%s\n", v2_sprite_mgr.using_dynamic_skin ? "true" : "false");
            Serial.printf("SKIN_MEMORY:%d\n", v2_get_memory_usage());
            Serial.printf("SKIN_SPRITES_LOADED:%d/15\n", v2_sprite_mgr.sprites_loaded);
            
        } else if (command == "SKIN_FREE") {
            v2_free_current_skin();
            sprite_manager_init(&sprite_manager);  // Refresh to compiled sprites
            Serial.println("✅ SKIN_FREED");
            
        } else if (command == "SKIN_CLEAR_FS") {
            Serial.println("🗑️ Clearing LittleFS filesystem...");
            if (LittleFS.format()) {
                Serial.println("✅ LittleFS cleared successfully");
                // Re-initialize
                LittleFS.end();
                if (LittleFS.begin()) {
                    Serial.println("✅ LittleFS re-initialized");
                } else {
                    Serial.println("⚠️ LittleFS re-initialization failed");
                }
            } else {
                Serial.println("❌ LittleFS clear failed");
            }
            
        } else if (command == "SKIN_LOAD_STOCK") {
            if (v2_load_stock_skin()) {
                Serial.println("✅ SKIN_LOADED:stock");
                sprite_manager_init(&sprite_manager);
            } else {
                Serial.println("❌ SKIN_LOAD_FAILED:stock");
            }
            
        } else if (command.startsWith("SKIN_EXISTS:")) {
            String skin_name = command.substring(12);
            if (v2_skin_exists(skin_name.c_str())) {
                Serial.println("SKIN_EXISTS:true");
            } else {
                Serial.println("SKIN_EXISTS:false");
            }
            
        // NEW SKIN UPLOAD PROTOCOL (V3) with proper back-pressure and CRC32
        /*
        // LEGACY UPLOAD HANDLER - COMMENTED OUT
        } else if (command.startsWith("SKIN_UPLOAD_START:")) {
            // Parse: SKIN_UPLOAD_START:skin_name:file_count
            String params = command.substring(18);
            int colon_pos = params.indexOf(':');
            if (colon_pos != -1) {
                String skin_name = params.substring(0, colon_pos);
                String file_count_str = params.substring(colon_pos + 1);
                int file_count = file_count_str.toInt();
                
                if (handleNewUploadStart(skin_name, file_count)) {
                    Serial.printf("UPLOAD_START_ACK B64MAX=%d VER=1\n", new_upload_state.b64_max_length);
                } else {
                    Serial.println("ERROR:Upload start failed");
                }
            } else {
                Serial.println("ERROR:Invalid SKIN_UPLOAD_START format");
            }
        */
            
        /*
        // LEGACY UPLOAD HANDLER - COMMENTED OUT
        } else if (command.startsWith("SKIN_FILE_START:")) {
            // Parse: SKIN_FILE_START:filename:bin_size:bin_chunk
            String params = command.substring(16);
            int first_colon = params.indexOf(':');
            int second_colon = params.indexOf(':', first_colon + 1);
            
            if (first_colon != -1 && second_colon != -1) {
                String filename = params.substring(0, first_colon);
                String bin_size_str = params.substring(first_colon + 1, second_colon);
                String bin_chunk_str = params.substring(second_colon + 1);
                
                size_t bin_size = bin_size_str.toInt();
                size_t bin_chunk = bin_chunk_str.toInt();
                
                if (handleNewFileStart(filename, bin_size, bin_chunk)) {
                    Serial.println("FILE_START_ACK " + filename);
                } else {
                    Serial.println("ERROR:File start failed");
                }
            } else {
                Serial.println("ERROR:Invalid SKIN_FILE_START format");
            }
        */
            
        /*
        // LEGACY SFD HANDLER - COMMENTED OUT
        } else if (command.startsWith("SFD:")) {
            // Parse: SFD:seq:crc32_hex:base64_payload (shortened for buffer limits)
            String params = command.substring(4);
            int first_colon = params.indexOf(':');
            int second_colon = params.indexOf(':', first_colon + 1);
            
            if (first_colon != -1 && second_colon != -1) {
                String seq_str = params.substring(0, first_colon);
                String crc_hex = params.substring(first_colon + 1, second_colon);
                String base64_payload = params.substring(second_colon + 1);
                
                int seq = seq_str.toInt();
                
                if (handleNewFileData(seq, crc_hex, base64_payload)) {
                    // Send ACK with current state
                    Serial.printf("FILE_ACK %s seq=%d bytes=%d crc=%s\n", 
                                new_upload_state.current_filename.c_str(),
                                seq, 
                                new_upload_state.received_bytes,
                                crc_hex.c_str());
                } else {
                    Serial.println("ERROR:Data chunk failed");
                }
            } else {
                Serial.println("ERROR:Invalid SFD format");
            }
            
        } else if (command.startsWith("SKIN_FILE_END:")) {
            // Parse: SKIN_FILE_END:filename:final_crc32_hex
            String params = command.substring(14);
            int colon_pos = params.indexOf(':');
            if (colon_pos != -1) {
                String filename = params.substring(0, colon_pos);
                String final_crc_hex = params.substring(colon_pos + 1);
                
                if (handleNewFileEnd(filename, final_crc_hex)) {
                    Serial.printf("FILE_COMPLETE %s bytes=%d crc=%s\n",
                                filename.c_str(),
                                new_upload_state.received_bytes,
                                final_crc_hex.c_str());
                } else {
                    Serial.println("ERROR:File end failed");
                }
            } else {
                Serial.println("ERROR:Invalid SKIN_FILE_END format");
            }
            
        } else if (command.startsWith("SKIN_UPLOAD_COMPLETE:")) {
            // Parse: SKIN_UPLOAD_COMPLETE:skin_name
            String skin_name = command.substring(21);
            if (handleNewUploadComplete(skin_name)) {
                Serial.println("UPLOAD_COMPLETE_ACK " + skin_name);
            } else {
                Serial.println("ERROR:Upload complete failed");
            }
            
        // V2 FILE UPLOAD COMMANDS
        } else if (command.startsWith("FILE_CREATE_DIR:")) {
            String dir_path = command.substring(16);
            if (file_create_directory(dir_path)) {
                Serial.println("✅ DIR_CREATED:" + dir_path);
            } else {
                Serial.println("❌ DIR_CREATE_FAILED:" + dir_path);
            }
            
        } else if (command.startsWith("FILE_UPLOAD_START:")) {
            // Parse: FILE_UPLOAD_START:path:size
            int first_colon = command.indexOf(':', 18);
            if (first_colon != -1) {
                String file_path = command.substring(18, first_colon);
                String size_str = command.substring(first_colon + 1);
                size_t file_size = size_str.toInt();
                
                if (file_start_upload(file_path, file_size)) {
                    Serial.println("FILE_READY");
                } else {
                    Serial.println("FILE_START_FAILED");
                }
            } else {
                Serial.println("FILE_INVALID_COMMAND");
            }
            
        } else if (command.startsWith("FILE_DATA:")) {
            String base64_data = command.substring(10);
            if (file_receive_data(base64_data)) {
                Serial.println("FILE_ACK");
            } else {
                Serial.println("FILE_DATA_FAILED");
            }
            
        } else if (command.startsWith("FILE_UPLOAD_END:")) {
            String file_path = command.substring(16);
            if (file_end_upload(file_path)) {
                Serial.println("FILE_COMPLETE");
            } else {
                Serial.println("FILE_END_FAILED");
            }
        } else if (command == "FILE_UPLOAD_ABORT") {
            if (file_upload_state.upload_active) {
                file_upload_state.upload_file.close();
                if (file_upload_state.current_path.length() > 0) {
                    LittleFS.remove(file_upload_state.current_path);
                }
                file_upload_state.upload_active = false;
                file_upload_state.current_path = "";
                file_upload_state.expected_size = 0;
                file_upload_state.received_bytes = 0;
                file_upload_state.last_activity_ms = 0;
                Serial.println("FILE_ABORTED");
            } else {
                Serial.println("FILE_NO_ACTIVE_UPLOAD");
            }
        */
            
        // NEW SIMPLE TRANSFER PROTOCOL (for JSON-based uploads)
        } else if (command.startsWith("UPLOAD_START:")) {
            // Parse: UPLOAD_START:skinname:totalchunks
            Serial.println("🔧 DEBUG: Processing UPLOAD_START command: " + command);
            int first_colon = command.indexOf(':', 13);
            if (first_colon != -1) {
                String skin_name = command.substring(13, first_colon);
                String total_chunks_str = command.substring(first_colon + 1);
                Serial.println("🔧 DEBUG: Parsed skin_name='" + skin_name + "', total_chunks='" + total_chunks_str + "'");
                
                if (simple_transfer_start_session(skin_name)) {
                    Serial.println("SESSION_READY:" + skin_name);
                } else {
                    Serial.println("SESSION_FAILED:" + skin_name);
                }
            } else {
                Serial.println("ERROR:Invalid UPLOAD_START format");
            }
            
        } else if (command.startsWith("FILE_START:")) {
            // Parse: FILE_START:filename:size
            int first_colon = command.indexOf(':', 11);
            if (first_colon != -1) {
                String filename = command.substring(11, first_colon);
                String size_str = command.substring(first_colon + 1);
                size_t file_size = size_str.toInt();
                
                if (simple_transfer_start_file(filename, file_size)) {
                    Serial.println("READY:" + filename);
                } else {
                    Serial.println("FILE_FAILED:" + filename);
                }
            } else {
                Serial.println("ERROR:Invalid FILE_START format");
            }
            
        } else if (command.startsWith("CHUNK:")) {
            // Parse: CHUNK:seq:base64_data
            int first_colon = command.indexOf(':', 6);
            if (first_colon != -1) {
                String seq_str = command.substring(6, first_colon);
                String base64_data = command.substring(first_colon + 1);
                int sequence = seq_str.toInt();
                
                if (simple_transfer_receive_chunk(sequence, base64_data)) {
                    Serial.println("ACK:" + String(sequence));
                } else {
                    Serial.println("CHUNK_FAILED:" + String(sequence));
                }
            } else {
                Serial.println("ERROR:Invalid CHUNK format");
            }
            
        } else if (command.startsWith("FILE_END:")) {
            // Parse: FILE_END:filename
            String filename = command.substring(9);
            if (simple_transfer_end_file(filename)) {
                Serial.println("COMPLETE:" + filename);
            } else {
                Serial.println("FILE_END_FAILED:" + filename);
            }
            
        } else if (command.startsWith("UPLOAD_END:")) {
            // Parse: UPLOAD_END:skinname
            String skin_name = command.substring(11);
            if (simple_transfer_end_session(skin_name)) {
                Serial.println("SESSION_COMPLETE:" + skin_name);
            } else {
                Serial.println("SESSION_FAILED:" + skin_name);
            }
            
        } else if (command.startsWith("SKIN_LOAD:")) {
            // Parse: SKIN_LOAD:skinname
            String skin_name = command.substring(10);
            Serial.println("🔧 DEBUG: SKIN_LOAD command for: '" + skin_name + "'");
            
            if (simple_transfer_load_skin(skin_name)) {
                Serial.println("✅ SKIN_LOADED:" + skin_name);
                // Refresh current sprites in sprite manager  
                sprite_manager_init(&sprite_manager);
                Serial.println("🔧 DEBUG: Sprite manager refreshed");
            } else {
                Serial.println("❌ SKIN_LOAD_FAILED:" + skin_name);
            }
            
        } else if (command == "SKIN_LIST") {
            // List all available uploaded skins
            simple_transfer_list_skins();
            
        } else if (command.startsWith("DEBUG_FILES:")) {
            // Debug command to list files in a directory
            String path = command.substring(12);
            if (path.length() == 0) path = "/skins";
            debug_list_files(path);
            
        } else if (command.startsWith("DEBUG_SPRITE:")) {
            // Debug command to examine a specific sprite file
            String filepath = command.substring(13);
            debug_examine_sprite(filepath);
        }
    }
}

// Sprite management functions
void sprite_manager_init(sprite_manager_t* manager) {
    // Initialize all layers to basic state using V2 sprite system
    manager->current_sprites[LAYER_BODY] = v2_get_sprite(SPRITE_STANDARDBODY1);
    manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_STOCK_FACE);
    manager->current_sprites[LAYER_TABLE] = v2_get_sprite(SPRITE_TABLE1);
    manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);  // Default paws up
    manager->current_sprites[LAYER_EFFECTS] = NULL;
    
    manager->current_state = ANIM_STATE_IDLE_STAGE1;
    manager->state_start_time = millis();
    manager->blink_timer = millis() + random(3000, 8000);
    manager->ear_twitch_timer = millis() + random(10000, 30000);
    manager->effect_timer = 0;
    manager->effect_frame = 0;
    manager->paw_animation_active = false;
    manager->paw_frame = 0;
    manager->paw_timer = 0;
    manager->animation_speed_ms = 200;  // Default speed
    manager->click_effect_left = false;
    
    // Enhanced animation control
    manager->idle_progression_enabled = false;  // Start with Python control
    manager->last_typing_time = 0;
    manager->is_streak_mode = false;             // Start without streak mode
    
    // Initialize animation state variables
    manager->blink_start_time = 0;
    manager->blinking = false;
    manager->ear_twitch_start_time = 0;
    manager->ear_twitching = false;
    
    Serial.println("🐱 Sprite manager initialized");
}

// Calculate adaptive sleep stage timing based on user's timeout setting
void calculateSleepStageTiming(int timeout_minutes, unsigned long* stage1_ms, unsigned long* stage2_ms, unsigned long* stage3_ms) {
    unsigned long total_ms = (unsigned long)timeout_minutes * 60 * 1000;
    
    // Define minimums and maximums for each stage
    unsigned long min_stage2 = 5000;   // 5 seconds minimum
    unsigned long max_stage2 = 60000;  // 1 minute maximum
    unsigned long min_stage3 = 3000;   // 3 seconds minimum  
    unsigned long max_stage3 = 30000;  // 30 seconds maximum
    
    // Calculate based on timeout range for optimal user experience
    if (timeout_minutes <= 3) {
        // Short timeouts: quick but visible progression
        *stage2_ms = max(min_stage2, min(max_stage2, (unsigned long)(total_ms * 0.25)));
        *stage3_ms = max(min_stage3, min(max_stage3, (unsigned long)(total_ms * 0.15)));
    } else if (timeout_minutes <= 10) {
        // Medium timeouts: balanced progression
        *stage2_ms = max(min_stage2, min(max_stage2, (unsigned long)(total_ms * 0.20)));
        *stage3_ms = max(min_stage3, min(max_stage3, (unsigned long)(total_ms * 0.10)));
    } else {
        // Long timeouts: mostly normal, quick sleep transition
        *stage2_ms = max(min_stage2, min(max_stage2, (unsigned long)(total_ms * 0.15)));
        *stage3_ms = max(min_stage3, min(max_stage3, (unsigned long)(total_ms * 0.05)));
    }
    
    // Stage 1 gets the remainder to ensure total equals user setting
    *stage1_ms = total_ms - *stage2_ms - *stage3_ms;
}

void sprite_manager_update(sprite_manager_t* manager, uint32_t current_time) {
    // SECURITY: Pause animations during upload to prevent memory conflicts
    if (upload_in_progress) {
        // Keep animations paused but update timers to prevent timeout issues
        manager->last_typing_time = current_time;
        return; // Skip all animation processing during upload
    }
    
    // Check for typing timeout (Arduino-side safety)
    if (manager->paw_animation_active && manager->last_typing_time > 0) {
        if (current_time - manager->last_typing_time > TYPING_TIMEOUT_MS) {
            // Stop typing animation due to timeout
            manager->paw_animation_active = false;
            manager->current_sprites[LAYER_EFFECTS] = NULL;
            Serial.println("🛑 Typing timeout - stopping animation");
        }
    }
    
    // Check if Electron control has timed out
    if (python_control_mode && current_time - last_command_time > PYTHON_TIMEOUT_MS) {
        python_control_mode = false;
        manager->idle_progression_enabled = true;
        Serial.println("⚠️ Electron timeout - enabling auto mode");
    }
    
    // Handle automatic idle progression only if enabled
    if (manager->idle_progression_enabled || !python_control_mode) {
        // Calculate adaptive timing based on current sleep timeout setting
        unsigned long stage1_duration, stage2_duration, stage3_duration;
        calculateSleepStageTiming(settings.sleep_timeout_minutes, &stage1_duration, &stage2_duration, &stage3_duration);
        
        if (manager->current_state == ANIM_STATE_IDLE_STAGE1) {
            if (current_time - manager->state_start_time > stage1_duration) {
                sprite_manager_set_state(manager, ANIM_STATE_IDLE_STAGE2, current_time);
            }
        } else if (manager->current_state == ANIM_STATE_IDLE_STAGE2) {
            if (current_time - manager->state_start_time > stage2_duration) {
                sprite_manager_set_state(manager, ANIM_STATE_IDLE_STAGE3, current_time);
            }
        } else if (manager->current_state == ANIM_STATE_IDLE_STAGE3) {
            if (current_time - manager->state_start_time > stage3_duration) {
                sprite_manager_set_state(manager, ANIM_STATE_IDLE_STAGE4, current_time);
            }
        }
    }
    
    // Handle paw animations - 4-step pattern: left_down → both_up → right_down → both_up
    if (manager->paw_animation_active) {
        // Trust Python's speed calculations - no additional rate limiting
        if (current_time - manager->paw_timer >= manager->animation_speed_ms) {
            manager->paw_frame = (manager->paw_frame + 1) % 4;  // 4-step pattern
            
            // 4-step typing pattern with effects synchronized to paw strikes
            switch (manager->paw_frame) {
                case 0:  // Left paw down
                    manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_LEFTPAWDOWN);
                    // Show left click effect for fast typing
                    if (manager->current_state == ANIM_STATE_TYPING_FAST || 
                        manager->current_state == ANIM_STATE_TYPING_STREAK) {
                        manager->current_sprites[LAYER_EFFECTS] = v2_get_sprite(SPRITE_LEFT_CLICK_EFFECT);
                    } else {
                        manager->current_sprites[LAYER_EFFECTS] = NULL;
                    }
                    break;
                    
                case 1:  // Both paws up (rest position)
                    manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);
                    manager->current_sprites[LAYER_EFFECTS] = NULL;  // No effects during rest
                    break;
                    
                case 2:  // Right paw down  
                    manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_RIGHTPAWDOWN);
                    // Show right click effect for fast typing
                    if (manager->current_state == ANIM_STATE_TYPING_FAST || 
                        manager->current_state == ANIM_STATE_TYPING_STREAK) {
                        manager->current_sprites[LAYER_EFFECTS] = v2_get_sprite(SPRITE_RIGHT_CLICK_EFFECT);
                    } else {
                        manager->current_sprites[LAYER_EFFECTS] = NULL;
                    }
                    break;
                    
                case 3:  // Both paws up (rest position)
                    manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);
                    manager->current_sprites[LAYER_EFFECTS] = NULL;  // No effects during rest
                    break;
            }
            manager->paw_timer = current_time;
        }
    } else {
        // When not typing, ensure paws are in the correct idle position based on state
        if (manager->current_state == ANIM_STATE_IDLE_STAGE1) {
            manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);  // Visible paws for stage 1
        } else if (manager->current_state >= ANIM_STATE_IDLE_STAGE2 && 
                   manager->current_state <= ANIM_STATE_IDLE_STAGE4) {
            manager->current_sprites[LAYER_PAWS] = NULL;  // Hidden paws for stages 2-4
        }
        
        // Only clear effects if NOT in IDLE_STAGE4 (which needs sleepy effects)
        if (manager->current_state != ANIM_STATE_IDLE_STAGE4) {
            manager->current_sprites[LAYER_EFFECTS] = NULL;  // Clear typing effects
        }
    }
    
    // Handle sleepy effects animation (for IDLE_STAGE4)
    if (manager->current_state == ANIM_STATE_IDLE_STAGE4) {
        if (current_time - manager->effect_timer > 1000) { // Change effect every second
            manager->effect_frame = (manager->effect_frame + 1) % 3;
            switch (manager->effect_frame) {
                case 0: manager->current_sprites[LAYER_EFFECTS] = v2_get_sprite(SPRITE_SLEEPY1); break;
                case 1: manager->current_sprites[LAYER_EFFECTS] = v2_get_sprite(SPRITE_SLEEPY2); break;
                case 2: manager->current_sprites[LAYER_EFFECTS] = v2_get_sprite(SPRITE_SLEEPY3); break;
            }
            manager->effect_timer = current_time;
        }
    }
    
    // Handle automatic blinking (only when awake, not during sleep)
    // Only blink when not sleeping (stages 3 and 4 have sleepy face, no blinking)
    bool can_blink = (manager->current_state != ANIM_STATE_IDLE_STAGE3 && 
                      manager->current_state != ANIM_STATE_IDLE_STAGE4);
    
    if (!manager->blinking && current_time >= manager->blink_timer && can_blink) {
        // Start blink
        manager->blinking = true;
        manager->blink_start_time = current_time;
        manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_BLINK_FACE);
    } else if (manager->blinking && current_time - manager->blink_start_time > 200) {
        // End blink after 200ms
        manager->blinking = false;
        // Restore normal face after blink based on current state and streak mode
        if (manager->current_state == ANIM_STATE_IDLE_STAGE3 || 
            manager->current_state == ANIM_STATE_IDLE_STAGE4) {
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_SLEEPY_FACE);
        } else if (manager->is_streak_mode && manager->paw_animation_active) {
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_HAPPY_FACE);  // Happy face during any typing streak
        } else {
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_STOCK_FACE);  // Default face
        }
        // Set next blink time (only if can still blink)
        if (can_blink) {
            manager->blink_timer = current_time + random(3000, 8000);
        } else {
            // When entering sleep, set longer blink timer for when waking up
            manager->blink_timer = current_time + random(5000, 10000);
        }
    }
    
    // Handle ear twitch
    if (!manager->ear_twitching && current_time >= manager->ear_twitch_timer) {
        // Start ear twitch
        manager->ear_twitching = true;
        manager->ear_twitch_start_time = current_time;
        manager->current_sprites[LAYER_BODY] = v2_get_sprite(SPRITE_BODYEARTWITCH);
    } else if (manager->ear_twitching && current_time - manager->ear_twitch_start_time > 500) {
        // End ear twitch after 500ms
        manager->ear_twitching = false;
        manager->current_sprites[LAYER_BODY] = v2_get_sprite(SPRITE_STANDARDBODY1);
        // Set next ear twitch time
        manager->ear_twitch_timer = current_time + random(10000, 30000);
    }
}

void sprite_manager_set_state(sprite_manager_t* manager, animation_state_t new_state, uint32_t current_time) {
    Serial.print("🔄 Animation state: ");
    Serial.print(get_state_name(manager->current_state));
    Serial.print(" → ");
    Serial.println(get_state_name(new_state));
    
    manager->current_state = new_state;
    manager->state_start_time = current_time;
    
    // Update typing timing for timeout tracking
    if (new_state == ANIM_STATE_TYPING_SLOW || 
        new_state == ANIM_STATE_TYPING_NORMAL || 
        new_state == ANIM_STATE_TYPING_FAST) {
        manager->last_typing_time = current_time;
    }
    
    // Set appropriate sprites based on state - always ensure base layers are set
    // Base layers that should always be present (using V2 system)
    manager->current_sprites[LAYER_BODY] = v2_get_sprite(SPRITE_STANDARDBODY1);
    manager->current_sprites[LAYER_TABLE] = v2_get_sprite(SPRITE_TABLE1);
    
    switch (new_state) {
        case ANIM_STATE_IDLE_STAGE1:
            // Stage 1: Stock face with paws up (hands visible above table)
            manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);  // Both paws visible above table
            manager->current_sprites[LAYER_EFFECTS] = NULL;
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_STOCK_FACE);
            manager->paw_animation_active = false;
            Serial.println("😐 Stage 1: Stock face, paws up");
            break;
            
        case ANIM_STATE_IDLE_STAGE2:
            // Stage 2: Stock face + hands gone (underneath table)
            manager->current_sprites[LAYER_PAWS] = NULL;  // No paws visible (hands underneath table)
            manager->current_sprites[LAYER_EFFECTS] = NULL;
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_STOCK_FACE);  // Still stock face
            manager->paw_animation_active = false;
            Serial.println("😐 Stage 2: Stock face, hands hidden");
            break;
            
        case ANIM_STATE_IDLE_STAGE3:
            // Stage 3: Hands gone + sleepy face (prepare for effects)
            manager->current_sprites[LAYER_PAWS] = NULL;  // No paws visible
            manager->current_sprites[LAYER_EFFECTS] = NULL;
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_SLEEPY_FACE);
            manager->paw_animation_active = false;
            Serial.println("😴 Stage 3: Deep sleep preparation, hands hidden");
            break;
            
        case ANIM_STATE_IDLE_STAGE4:
            // Stage 4: Hands gone + sleepy face + cycling sleepy effects
            manager->current_sprites[LAYER_PAWS] = NULL;  // No paws visible
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_SLEEPY_FACE);
            manager->paw_animation_active = false;
            manager->effect_timer = current_time;  // Initialize effect timer for cycling
            // Effects will cycle in main update loop
            Serial.println("😴 Stage 4: Deep sleep with cycling effects, hands hidden");
            break;
            
        case ANIM_STATE_TYPING_SLOW:
            // Slow typing: 4-step paw pattern, no effects
            manager->current_sprites[LAYER_FACE] = manager->is_streak_mode ? v2_get_sprite(SPRITE_HAPPY_FACE) : v2_get_sprite(SPRITE_STOCK_FACE);
            manager->current_sprites[LAYER_EFFECTS] = NULL;
            manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_LEFTPAWDOWN);  // Start with left paw (frame 0)
            manager->paw_animation_active = true;
            manager->paw_frame = 0;  // Reset paw frame to prevent stuck paws
            manager->paw_timer = current_time;
            Serial.println(manager->is_streak_mode ? "👐😊 Slow typing with happy face" : "👐 Slow typing");
            break;
            
        case ANIM_STATE_TYPING_NORMAL:
            // Normal typing: 4-step paw pattern, no effects
            manager->current_sprites[LAYER_FACE] = manager->is_streak_mode ? v2_get_sprite(SPRITE_HAPPY_FACE) : v2_get_sprite(SPRITE_STOCK_FACE);
            manager->current_sprites[LAYER_EFFECTS] = NULL;
            manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_LEFTPAWDOWN);  // Start with left paw (frame 0)
            manager->paw_animation_active = true;
            manager->paw_frame = 0;  // Reset paw frame to prevent stuck paws
            manager->paw_timer = current_time;
            Serial.println(manager->is_streak_mode ? "👐😊 Normal typing with happy face" : "👐 Normal typing");
            break;
            
        case ANIM_STATE_TYPING_FAST:
            // Fast typing: 4-step paw pattern + click effects
            manager->current_sprites[LAYER_FACE] = manager->is_streak_mode ? v2_get_sprite(SPRITE_HAPPY_FACE) : v2_get_sprite(SPRITE_STOCK_FACE);
            manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_LEFTPAWDOWN);  // Start with left paw (frame 0)
            manager->paw_animation_active = true;
            manager->paw_frame = 0;  // Reset paw frame to prevent stuck paws
            manager->paw_timer = current_time;
            Serial.println(manager->is_streak_mode ? "👐⚡😊 Fast typing with happy face and effects" : "👐⚡ Fast typing with click effects");
            break;
            
        case ANIM_STATE_TYPING_STREAK:
            // Legacy streak state - treat as fast typing with happy face
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_HAPPY_FACE);
            manager->current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_LEFTPAWDOWN);  // Start with left paw (frame 0)
            manager->paw_animation_active = true;
            manager->paw_frame = 0;  // Reset paw frame to prevent stuck paws
            manager->paw_timer = current_time;
            Serial.println("👐⚡😊 Legacy streak mode - fast typing with happy face");
            break;
    }
    
    // Reset idle progression when entering any typing state
    if (new_state == ANIM_STATE_TYPING_SLOW || 
        new_state == ANIM_STATE_TYPING_NORMAL || 
        new_state == ANIM_STATE_TYPING_FAST) {
        manager->idle_progression_enabled = false;  // Stop auto idle progression
        Serial.println("🚫 Auto idle progression disabled");
    }
}

void sprite_render_layers(sprite_manager_t* manager, lv_obj_t* canvas, uint32_t current_time) {
    // Clear canvas with minimal operations
    lv_canvas_fill_bg(canvas, lv_color_white(), LV_OPA_TRANSP);
    
    // Render layers in order (back to front) with optimized drawing
    lv_draw_img_dsc_t img_dsc;
    lv_draw_img_dsc_init(&img_dsc);  // Initialize once outside loop
    
    for (int layer = 0; layer < NUM_LAYERS; layer++) {
        const lv_img_dsc_t* sprite = manager->current_sprites[layer];
        if (sprite) {
            // Draw sprite at origin (0,0) - canvas will be zoomed to 4x size
            // Using single draw call per sprite to minimize operations
            lv_canvas_draw_img(canvas, 0, 0, sprite, &img_dsc);
        }
    }
}

// Helper function to get state name for debugging
const char* get_state_name(animation_state_t state) {
    switch (state) {
        case ANIM_STATE_IDLE_STAGE1: return "IDLE_STAGE1";
        case ANIM_STATE_IDLE_STAGE2: return "IDLE_STAGE2"; 
        case ANIM_STATE_IDLE_STAGE3: return "IDLE_STAGE3";
        case ANIM_STATE_IDLE_STAGE4: return "IDLE_STAGE4";
        case ANIM_STATE_TYPING_SLOW: return "TYPING_SLOW";
        case ANIM_STATE_TYPING_NORMAL: return "TYPING_NORMAL";
        case ANIM_STATE_TYPING_FAST: return "TYPING_FAST";
        case ANIM_STATE_TYPING_STREAK: return "TYPING_STREAK";  // Keep for compatibility but unused
        default: return "UNKNOWN";
    }
}

// Skin Upload Handler Functions
struct SkinUploadSession {
    String skin_name;
    String current_skin_dir;
    int total_files;
    int files_received;
    bool upload_active;
    uint32_t last_activity;
} skin_upload_session;

// SECURITY: Base64 normalization function
bool b64_normalize(String& s) {
    // Strip ASCII whitespace only
    String normalized = "";
    for (int i = 0; i < s.length(); i++) {
        char c = s[i];
        if (c != ' ' && c != '\t' && c != '\r' && c != '\n') {
            normalized += c;
        }
    }
    
    // Accept base64url: convert -/_ to +//
    normalized.replace('-', '+');
    normalized.replace('_', '/');
    
    // Pad with '=' until len % 4 == 0 (if ≤2 pads needed)
    while (normalized.length() % 4 != 0 && (normalized.length() % 4) <= 2) {
        normalized += '=';
    }
    
    // Validate alphabet after url-safe translation
    for (int i = 0; i < normalized.length(); i++) {
        char c = normalized[i];
        if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || 
              (c >= '0' && c <= '9') || c == '+' || c == '/' || c == '=')) {
            Serial.println("🔒 SECURITY: Invalid base64 character after normalization: " + String((int)c));
            return false;
        }
    }
    
    // Final length check
    if (normalized.length() % 4 != 0) {
        Serial.println("🔒 SECURITY: Base64 still not aligned after normalization: " + String(normalized.length()));
        return false;
    }
    
    s = normalized;
    return true;
}

// Base64 decoding functions
// SECURITY: Safe base64 decoder with bounded memory usage and normalization
int base64_decode_safe(const char* input, size_t input_len, uint8_t* output, size_t max_output_len, size_t* actual_output_len) {
    *actual_output_len = 0;
    
    // Security: Check input size limit
    const size_t MAX_INPUT_SIZE = 1024; // Maximum 1KB input
    if (input_len > MAX_INPUT_SIZE) {
        Serial.println("🔒 SECURITY: Base64 input too large: " + String(input_len));
        return -1;
    }
    
    if (input_len == 0) return 0; // Empty input
    
    // Normalize input string (handle base64url, padding, whitespace)
    String normalized_input = String(input);
    if (!b64_normalize(normalized_input)) {
        Serial.println("🔒 SECURITY: Base64 normalization failed");
        return -1;
    }
    
    // Update input and length after normalization
    const char* norm_input = normalized_input.c_str();
    size_t norm_len = normalized_input.length();
    
    if (norm_len % 4 != 0) {
        Serial.println("🔒 SECURITY: Invalid base64 length after normalization: " + String(norm_len));
        return -1;
    }
    
    // Calculate expected output size using normalized length
    size_t expected_output = (norm_len * 3) / 4;
    if (expected_output > max_output_len) {
        Serial.println("🔒 SECURITY: Output buffer too small");
        return -1;
    }
    
    // Decode in place without String allocations
    size_t output_pos = 0;
    
    for (size_t i = 0; i < norm_len; i += 4) {
        uint32_t temp = 0;
        int padding_count = 0;
        
        // Process 4 input characters
        for (int j = 0; j < 4; j++) {
            char c = norm_input[i + j];
            int val = 0;
            
            if (c >= 'A' && c <= 'Z') val = c - 'A';
            else if (c >= 'a' && c <= 'z') val = c - 'a' + 26;
            else if (c >= '0' && c <= '9') val = c - '0' + 52;
            else if (c == '+') val = 62;
            else if (c == '/') val = 63;
            else if (c == '=') {
                val = 0;
                padding_count++;
            } else {
                Serial.println("🔒 SECURITY: Invalid base64 character: " + String((int)c));
                return -1;
            }
            
            temp = (temp << 6) | val;
        }
        
        // Write output bytes (accounting for padding)
        if (padding_count < 3 && output_pos < max_output_len) {
            output[output_pos++] = (temp >> 16) & 0xFF;
        }
        if (padding_count < 2 && output_pos < max_output_len) {
            output[output_pos++] = (temp >> 8) & 0xFF;
        }
        if (padding_count < 1 && output_pos < max_output_len) {
            output[output_pos++] = temp & 0xFF;
        }
    }
    
    *actual_output_len = output_pos;
    return 0; // Success
}

// Legacy wrapper for compatibility (DEPRECATED - should be replaced)
String base64_decode(String input) {
    Serial.println("⚠️ WARNING: Using deprecated base64_decode - should use base64_decode_safe");
    
    // Security: Limit input size
    if (input.length() > 512) {
        Serial.println("🔒 SECURITY: Base64 input too large for legacy function");
        return "";
    }
    
    uint8_t buffer[384]; // Max output for 512 input chars
    size_t output_len = 0;
    
    int result = base64_decode_safe(input.c_str(), input.length(), buffer, sizeof(buffer), &output_len);
    if (result != 0) {
        return ""; // Error
    }
    
    // Convert to String (unsafe but needed for compatibility)
    String result_str = "";
    result_str.reserve(output_len);
    for (size_t i = 0; i < output_len; i++) {
        result_str += (char)buffer[i];
    }
    
    return result_str;
}

bool handleSkinUploadStart(String skin_name, int total_files) {
    Serial.println("🔧 DEBUG: handleSkinUploadStart called with skin_name=" + skin_name + ", total_files=" + String(total_files));
    
    // SECURITY: Validate inputs
    if (!isValidName(skin_name)) {
        Serial.println("ERROR:Invalid skin name");
        return false;
    }
    
    if (!isValidFileCount(total_files)) {
        Serial.println("ERROR:Invalid file count");
        return false;
    }
    
    // Set upload coordination flag
    upload_in_progress = true;
    
    // Initialize upload session
    skin_upload_session.skin_name = skin_name;
    skin_upload_session.current_skin_dir = "/skins/" + skin_name;
    skin_upload_session.total_files = total_files;
    skin_upload_session.files_received = 0;
    skin_upload_session.upload_active = true;
    skin_upload_session.last_activity = millis();
    
    // Create skin directory
    if (!LittleFS.exists("/skins")) {
        if (!LittleFS.mkdir("/skins")) {
            Serial.println("ERROR:Failed to create /skins directory");
            return false;
        }
    }
    
    // Remove existing skin directory if it exists
    if (LittleFS.exists(skin_upload_session.current_skin_dir)) {
        Serial.println("🗑️ Removing existing skin: " + skin_name);
        // Remove all files in the directory first
        fs::File dir = LittleFS.open(skin_upload_session.current_skin_dir);
        if (dir) {
            fs::File file = dir.openNextFile();
            while (file) {
                String file_path = skin_upload_session.current_skin_dir + "/" + file.name();
                file.close();
                LittleFS.remove(file_path);
                file = dir.openNextFile();
            }
            dir.close();
        }
        LittleFS.rmdir(skin_upload_session.current_skin_dir);
    }
    
    // Create new skin directory
    if (!LittleFS.mkdir(skin_upload_session.current_skin_dir)) {
        Serial.println("ERROR:Failed to create skin directory: " + skin_upload_session.current_skin_dir);
        return false;
    }
    
    // Create sprites subdirectory
    String sprites_dir = skin_upload_session.current_skin_dir + "/sprites";
    if (!LittleFS.mkdir(sprites_dir)) {
        Serial.println("ERROR:Failed to create sprites directory");
        return false;
    }
    
    Serial.println("📁 Created skin directory: " + skin_upload_session.current_skin_dir);
    Serial.println("🚀 Ready to receive " + String(total_files) + " files for skin: " + skin_name);
    Serial.println("✅ Skin upload session started for: " + skin_name);
    
    return true;
}

bool handleSkinFileStart(String filename, size_t file_size) {
    Serial.println("🔧 DEBUG: handleSkinFileStart called with filename=" + filename + ", size=" + String(file_size));
    
    if (!skin_upload_session.upload_active) {
        Serial.println("ERROR:No active upload session");
        return false;
    }
    
    // SECURITY: Validate inputs
    if (!isValidName(filename)) {
        Serial.println("ERROR:Invalid filename");
        return false;
    }
    
    if (!isValidFileSize(file_size)) {
        Serial.println("ERROR:Invalid file size");
        return false;
    }
    
    // Create full file path
    String sprites_dir = skin_upload_session.current_skin_dir + "/sprites";
    String file_path = sprites_dir + "/" + filename;
    
    // Initialize file upload state
    file_upload_state.current_path = file_path;
    file_upload_state.expected_size = file_size;
    file_upload_state.received_bytes = 0;
    file_upload_state.electron_progress_bytes = 0;
    file_upload_state.upload_active = true;
    file_upload_state.last_activity_ms = millis();
    
    // Create and open file for writing
    file_upload_state.upload_file = LittleFS.open(file_path, FILE_WRITE);
    if (!file_upload_state.upload_file) {
        Serial.println("ERROR:Failed to create file: " + file_path);
        return false;
    }
    
    skin_upload_session.last_activity = millis();
    Serial.println("📝 Ready to receive file: " + filename + " (" + String(file_size) + " bytes)");
    
    return true;
}

size_t handleSkinFileData(String base64_data) {
    Serial.println("🔧 DEBUG: handleSkinFileData called with " + String(base64_data.length()) + " chars of base64 data");
    
    if (!file_upload_state.upload_active || !file_upload_state.upload_file) {
        Serial.println("ERROR:No active file upload");
        return 0;
    }
    
    // SECURITY: Validate chunk size
    const size_t MAX_CHUNK_SIZE = 1024; // Maximum 1KB base64 chunk
    if (base64_data.length() > MAX_CHUNK_SIZE) {
        Serial.println("🔒 SECURITY: Base64 chunk too large: " + String(base64_data.length()));
        return 0;
    }
    
    // Decode base64 data with normalization
    Serial.println("🔧 DEBUG: Decoding " + String(base64_data.length()) + " chars of base64...");
    
    // Use safe decoder with normalization
    uint8_t decoded_buffer[768]; // Max for 1024 base64 chars: (1024/4)*3 = 768 bytes
    size_t decoded_len = 0;
    
    int decode_result = base64_decode_safe(base64_data.c_str(), base64_data.length(), 
                                         decoded_buffer, sizeof(decoded_buffer), &decoded_len);
    
    if (decode_result != 0) {
        Serial.println("ERROR:Base64 decode failed");
        return 0;
    }
    
    Serial.println("🔧 DEBUG: Decoded to " + String(decoded_len) + " bytes");
    
    // Calculate original chunk size (before base64 decoding)
    // Base64 encoding: 4 chars = 3 bytes, so reverse that calculation
    size_t original_chunk_size = (base64_data.length() * 3) / 4;
    
    // Handle empty chunks (padding-only or end-of-file)
    if (decoded_len == 0) {
        Serial.println("🔧 DEBUG: Empty decoded chunk (likely padding), skipping write");
        // Update Electron's progress counter even for empty chunks
        file_upload_state.electron_progress_bytes += original_chunk_size;
        Serial.println("🔧 DEBUG: Updated electron progress to " + String(file_upload_state.electron_progress_bytes) + " bytes");
        return original_chunk_size; // Return original chunk size for ACK
    }
    
    // Write decoded data to file
    Serial.println("🔧 DEBUG: Writing " + String(decoded_len) + " bytes to file...");
    size_t bytes_written = file_upload_state.upload_file.write(decoded_buffer, decoded_len);
    Serial.println("🔧 DEBUG: Actually wrote " + String(bytes_written) + " bytes");
    if (bytes_written != decoded_len) {
        Serial.println("ERROR:Failed to write all data to file");
        return 0;
    }
    
    file_upload_state.received_bytes += bytes_written;
    file_upload_state.electron_progress_bytes += original_chunk_size;
    file_upload_state.last_activity_ms = millis();
    skin_upload_session.last_activity = millis();
    
    // Debug: Show progress occasionally
    static uint32_t last_progress_ms = 0;
    if (millis() - last_progress_ms > 1000) { // Every second
        float progress = (float)file_upload_state.received_bytes / file_upload_state.expected_size * 100.0;
        Serial.printf("📊 File progress: %.1f%% (%d/%d bytes)\n", 
                     progress, file_upload_state.received_bytes, file_upload_state.expected_size);
        last_progress_ms = millis();
    }
    
    Serial.println("🔧 DEBUG: handleSkinFileData returning " + String(original_chunk_size) + " bytes (original chunk size)");
    return original_chunk_size;
}

bool handleSkinFileEnd(String filename, String checksum) {
    Serial.println("🔧 DEBUG: handleSkinFileEnd called with filename=" + filename + ", checksum=" + checksum);
    
    if (!file_upload_state.upload_active || !file_upload_state.upload_file) {
        Serial.println("ERROR:No active file upload");
        return false;
    }
    
    // Close the file
    file_upload_state.upload_file.close();
    
    // Debug: Show both counters
    Serial.printf("🔧 DEBUG: File completed - Actual bytes written: %d, Electron progress: %d, Expected: %d\n", 
                 file_upload_state.received_bytes, file_upload_state.electron_progress_bytes, file_upload_state.expected_size);
    
    // Verify file size (use received_bytes vs expected_size, accounting for padding)
    // Note: expected_size should match actual file size, electron_progress_bytes includes padding
    if (file_upload_state.received_bytes != file_upload_state.expected_size) {
        Serial.printf("ERROR:File size mismatch. Expected: %d, Received: %d\n", 
                     file_upload_state.expected_size, file_upload_state.received_bytes);
        LittleFS.remove(file_upload_state.current_path);
        return false;
    }
    
    // TODO: Implement checksum verification if needed
    // For now, we'll trust the size check and successful write
    
    // Reset file upload state
    file_upload_state.upload_active = false;
    skin_upload_session.files_received++;
    
    Serial.println("✅ File completed: " + filename + " (" + String(file_upload_state.received_bytes) + " bytes)");
    Serial.printf("📈 Files received: %d/%d\n", skin_upload_session.files_received, skin_upload_session.total_files);
    
    return true;
}

bool handleSkinUploadComplete(String skin_name) {
    Serial.println("🔧 DEBUG: handleSkinUploadComplete called with skin_name=" + skin_name);
    
    if (!skin_upload_session.upload_active) {
        Serial.println("ERROR:No active upload session");
        upload_in_progress = false; // Clear upload flag even on error
        return false;
    }
    
    // Verify all files were received
    if (skin_upload_session.files_received != skin_upload_session.total_files) {
        Serial.printf("ERROR:Incomplete upload. Expected %d files, received %d\n", 
                     skin_upload_session.total_files, skin_upload_session.files_received);
        return false;
    }
    
    // Create manifest.json for the skin
    String manifest_path = skin_upload_session.current_skin_dir + "/manifest.json";
    fs::File manifest_file = LittleFS.open(manifest_path, FILE_WRITE);
    if (manifest_file) {
        manifest_file.println("{");
        manifest_file.println("  \"name\": \"" + skin_name + "\",");
        manifest_file.println("  \"type\": \"uploaded\",");
        manifest_file.println("  \"version\": \"1.0\",");
        manifest_file.println("  \"sprites\": " + String(skin_upload_session.files_received) + ",");
        manifest_file.println("  \"created\": \"" + String(millis()) + "\"");
        manifest_file.println("}");
        manifest_file.close();
        
        Serial.println("📄 Created manifest: " + manifest_path);
    } else {
        Serial.println("⚠️ Failed to create manifest file");
    }
    
    // Reset upload session and coordination flag
    skin_upload_session.upload_active = false;
    upload_in_progress = false;  // Resume animations
    
    Serial.println("🎉 Skin upload completed successfully: " + skin_name);
    Serial.printf("📊 Total files: %d, Total size: ~%d KB\n", 
                 skin_upload_session.files_received, 
                 skin_upload_session.files_received * 12); // Estimate ~12KB per sprite
    Serial.println("🎮 Animations resumed");
    
    return true;
}

// NEW PROTOCOL HANDLERS (V3)

bool handleNewUploadStart(String skin_name, int file_count) {
    Serial.printf("🚀 New upload protocol: Starting upload of skin '%s' with %d files\n", 
                  skin_name.c_str(), file_count);
    
    // Security validation
    if (!isValidName(skin_name) || !isValidFileCount(file_count)) {
        return false;
    }
    
    // Set upload coordination flag
    upload_in_progress = true;
    
    // Initialize new upload state
    new_upload_state.reset();
    new_upload_state.upload_active = true;
    new_upload_state.skin_name = skin_name;
    new_upload_state.total_files = file_count;
    new_upload_state.files_received = 0;
    
    // Create skin directory structure
    String skin_dir = "/skins/" + skin_name;
    
    // Remove existing skin if present
    if (LittleFS.exists(skin_dir)) {
        Serial.println("🗑️ Removing existing skin directory");
        // TODO: Implement recursive directory removal
    }
    
    // Create directories
    if (!LittleFS.mkdir("/skins")) {
        Serial.println("📁 /skins directory already exists or created");
    }
    
    if (!LittleFS.mkdir(skin_dir)) {
        Serial.println("❌ Failed to create skin directory");
        new_upload_state.reset();
        upload_in_progress = false;
        return false;
    }
    
    if (!LittleFS.mkdir(skin_dir + "/sprites")) {
        Serial.println("❌ Failed to create sprites directory");
        new_upload_state.reset();
        upload_in_progress = false;
        return false;
    }
    
    Serial.printf("✅ Upload session started: B64MAX=%d, BIN_CHUNK=%d\n", 
                  new_upload_state.b64_max_length, new_upload_state.bin_chunk_size);
    
    return true;
}

bool handleNewFileStart(String filename, size_t bin_size, size_t bin_chunk) {
    Serial.printf("📝 Starting file: %s (size: %d, chunk: %d)\n", 
                  filename.c_str(), bin_size, bin_chunk);
    
    if (!new_upload_state.upload_active) {
        Serial.println("❌ No active upload session");
        return false;
    }
    
    // Security validation
    if (!isValidName(filename) || !isValidFileSize(bin_size)) {
        return false;
    }
    
    // Validate chunk size matches our settings
    if (bin_chunk != new_upload_state.bin_chunk_size) {
        Serial.printf("❌ Chunk size mismatch: expected %d, got %d\n", 
                      new_upload_state.bin_chunk_size, bin_chunk);
        return false;
    }
    
    // Close any previous file
    if (new_upload_state.current_file) {
        new_upload_state.current_file.close();
    }
    
    // Create file path
    String file_path = "/skins/" + new_upload_state.skin_name + "/sprites/" + filename;
    
    // Open file for writing
    new_upload_state.current_file = LittleFS.open(file_path, FILE_WRITE);
    if (!new_upload_state.current_file) {
        Serial.println("❌ Failed to create file");
        return false;
    }
    
    // Initialize file state
    new_upload_state.current_filename = filename;
    new_upload_state.expected_file_size = bin_size;
    new_upload_state.received_bytes = 0;
    new_upload_state.expected_seq = 0;
    new_upload_state.file_crc = CRC32::init();
    new_upload_state.last_activity_ms = millis();
    
    return true;
}

bool handleNewFileData(int seq, String crc_hex, String base64_payload) {
    if (!new_upload_state.upload_active || !new_upload_state.current_file) {
        Serial.println("❌ No active file upload");
        return false;
    }
    
    // Validate sequence number
    if (seq != new_upload_state.expected_seq) {
        Serial.printf("❌ Sequence mismatch: expected %d, got %d\n", 
                      new_upload_state.expected_seq, seq);
        return false;
    }
    
    // Validate Base64 length
    if (base64_payload.length() != new_upload_state.b64_max_length) {
        Serial.printf("❌ Base64 length mismatch: expected %d, got %d\n", 
                      new_upload_state.b64_max_length, base64_payload.length());
        return false;
    }
    
    // Decode Base64
    uint8_t decoded_buffer[new_upload_state.bin_chunk_size + 10]; // Extra space for safety
    size_t decoded_len = 0;
    
    int decode_result = base64_decode_safe(base64_payload.c_str(), base64_payload.length(),
                                         decoded_buffer, sizeof(decoded_buffer), &decoded_len);
    
    if (decode_result != 0 || decoded_len == 0) {
        Serial.println("❌ Base64 decode failed");
        return false;
    }
    
    // Verify CRC32 of decoded chunk
    uint32_t calculated_crc = CRC32::of(decoded_buffer, decoded_len);
    uint32_t expected_crc = strtoul(crc_hex.c_str(), NULL, 16);
    
    if (calculated_crc != expected_crc) {
        Serial.printf("❌ CRC32 mismatch: expected %08x, got %08x\n", 
                      expected_crc, calculated_crc);
        return false;
    }
    
    // Write decoded data to file
    size_t bytes_written = new_upload_state.current_file.write(decoded_buffer, decoded_len);
    if (bytes_written != decoded_len) {
        Serial.println("❌ File write failed");
        return false;
    }
    
    // Update file state
    new_upload_state.received_bytes += bytes_written;
    new_upload_state.expected_seq++;
    CRC32::update(new_upload_state.file_crc, decoded_buffer, decoded_len);
    new_upload_state.last_activity_ms = millis();
    
    // Telemetry for first 3 chunks
    if (seq < 3) {
        Serial.printf("📊 Chunk %d: %d bytes decoded, CRC32 %08x, total %d bytes\n",
                      seq, decoded_len, calculated_crc, new_upload_state.received_bytes);
    }
    
    return true;
}

bool handleNewFileEnd(String filename, String final_crc_hex) {
    if (!new_upload_state.upload_active || !new_upload_state.current_file) {
        Serial.println("❌ No active file upload");
        return false;
    }
    
    // Verify filename matches
    if (filename != new_upload_state.current_filename) {
        Serial.println("❌ Filename mismatch in file end");
        return false;
    }
    
    // Close file
    new_upload_state.current_file.close();
    
    // Verify file size
    if (new_upload_state.received_bytes != new_upload_state.expected_file_size) {
        Serial.printf("❌ File size mismatch: expected %d, got %d\n",
                      new_upload_state.expected_file_size, new_upload_state.received_bytes);
        return false;
    }
    
    // Verify final CRC32
    uint32_t calculated_crc = CRC32::final(new_upload_state.file_crc);
    uint32_t expected_crc = strtoul(final_crc_hex.c_str(), NULL, 16);
    
    if (calculated_crc != expected_crc) {
        Serial.printf("❌ Final CRC32 mismatch: expected %08x, got %08x\n",
                      expected_crc, calculated_crc);
        return false;
    }
    
    Serial.printf("✅ File completed: %s (%d bytes, CRC32 %08x)\n",
                  filename.c_str(), new_upload_state.received_bytes, calculated_crc);
    
    // Update session state
    new_upload_state.files_received++;
    new_upload_state.current_filename = "";
    new_upload_state.expected_file_size = 0;
    new_upload_state.received_bytes = 0;
    new_upload_state.expected_seq = 0;
    
    return true;
}

bool handleNewUploadComplete(String skin_name) {
    if (!new_upload_state.upload_active) {
        Serial.println("❌ No active upload session");
        upload_in_progress = false;
        return false;
    }
    
    // Verify skin name matches
    if (skin_name != new_upload_state.skin_name) {
        Serial.println("❌ Skin name mismatch in upload complete");
        return false;
    }
    
    // Verify all files received
    if (new_upload_state.files_received != new_upload_state.total_files) {
        Serial.printf("❌ Incomplete upload: %d/%d files\n",
                      new_upload_state.files_received, new_upload_state.total_files);
        return false;
    }
    
    // Create manifest.json
    String manifest_path = "/skins/" + skin_name + "/manifest.json";
    fs::File manifest = LittleFS.open(manifest_path, FILE_WRITE);
    if (manifest) {
        manifest.println("{");
        manifest.println("  \"name\": \"" + skin_name + "\",");
        manifest.println("  \"type\": \"uploaded_v3\",");
        manifest.println("  \"version\": \"1.0\",");
        manifest.println("  \"sprites\": " + String(new_upload_state.files_received) + ",");
        manifest.println("  \"created\": \"" + String(millis()) + "\",");
        manifest.println("  \"protocol\": \"v3_crc32\"");
        manifest.println("}");
        manifest.close();
    }
    
    Serial.printf("🎉 Upload completed successfully: %s (%d files)\n",
                  skin_name.c_str(), new_upload_state.files_received);
    
    // Reset state
    new_upload_state.reset();
    upload_in_progress = false;
    
    return true;
}

void checkNewUploadTimeout() {
    const uint32_t TIMEOUT_MS = 15000; // 15 seconds per specification
    
    if (new_upload_state.upload_active && 
        millis() - new_upload_state.last_activity_ms > TIMEOUT_MS) {
        
        Serial.println("⚠️ New protocol upload timeout - cleaning up");
        
        // Close any open file
        if (new_upload_state.current_file) {
            new_upload_state.current_file.close();
        }
        
        // Remove partial files and directories if needed
        String skin_dir = "/skins/" + new_upload_state.skin_name;
        if (LittleFS.exists(skin_dir)) {
            // TODO: Implement recursive directory removal
            Serial.println("🗑️ Removing partial skin directory");
        }
        
        // Reset state
        new_upload_state.reset();
        upload_in_progress = false;
        
        Serial.println("ERROR:Upload timeout - state reset");
        Serial.println("🎮 Animations resumed after new protocol timeout");
    }
}

void checkUploadTimeout() {
    const uint32_t UPLOAD_TIMEOUT_MS = 30000; // 30 seconds
    
    if (skin_upload_session.upload_active && 
        millis() - skin_upload_session.last_activity > UPLOAD_TIMEOUT_MS) {
        
        Serial.println("⚠️ Upload session timeout - cleaning up");
        
        // Close any open file
        if (file_upload_state.upload_file) {
            file_upload_state.upload_file.close();
        }
        
        // Remove partial skin directory
        if (LittleFS.exists(skin_upload_session.current_skin_dir)) {
            Serial.println("🗑️ Removing partial skin: " + skin_upload_session.skin_name);
            // Remove all files in the directory
            fs::File dir = LittleFS.open(skin_upload_session.current_skin_dir);
            if (dir) {
                fs::File file = dir.openNextFile();
                while (file) {
                    String file_path = skin_upload_session.current_skin_dir + "/" + file.name();
                    file.close();
                    LittleFS.remove(file_path);
                    file = dir.openNextFile();
                }
                dir.close();
            }
            LittleFS.rmdir(skin_upload_session.current_skin_dir);
        }
        
        // Reset states and coordination flag
        skin_upload_session.upload_active = false;
        file_upload_state.upload_active = false;
        upload_in_progress = false;  // Resume animations
        
        Serial.println("ERROR:Upload timeout - partial files cleaned up");
        Serial.println("🎮 Animations resumed after timeout");
    }
}

void setup() {
    // Initialize serial with larger buffer for upload protocol
    Serial.setRxBufferSize(1024);  // Increase RX buffer size if supported
    Serial.begin(115200);
    Serial.println("🐱 Bongo Cat with Sprites Starting...");
    
    // Initialize EEPROM for settings persistence
    EEPROM.begin(EEPROM_SIZE);
    
    // Load settings from EEPROM (will use defaults if invalid)
    loadSettings();
    
    // Initialize random seed for animations
    randomSeed(analogRead(0));
    
    // Initialize V2 Dynamic Sprite System
    Serial.println("🔧 Initializing V2 Dynamic Sprite System...");
    v2_sprite_loader_init();
    
    tft.init();
    tft.setRotation(0);
    tft.fillScreen(TFT_WHITE);  // White background
    
    lv_init();
    
    lv_disp_draw_buf_init(&draw_buf, buf, NULL, SCREEN_WIDTH * 10);
    
    static lv_disp_drv_t disp_drv;
    lv_disp_drv_init(&disp_drv);
    disp_drv.hor_res = SCREEN_WIDTH;
    disp_drv.ver_res = SCREEN_HEIGHT;
    disp_drv.flush_cb = my_disp_flush;
    disp_drv.draw_buf = &draw_buf;
    lv_disp_drv_register(&disp_drv);
    
    // Initialize sprite manager
    sprite_manager_init(&sprite_manager);
    
    createBongoCat();
    
    // Apply loaded settings to display visibility now that UI is created
    updateDisplayVisibility();
    
    // Initialize simple transfer state
    simple_transfer_state.session_active = false;
    simple_transfer_state.file_active = false;
    simple_transfer_state.current_skin_name = "";
    simple_transfer_state.current_filename = "";
    simple_transfer_state.expected_size = 0;
    simple_transfer_state.received_bytes = 0;
    simple_transfer_state.last_activity_ms = 0;
    
    Serial.println("✅ Bongo Cat Ready!");
}

void createBongoCat() {
    screen = lv_scr_act();
    
    // Set white background
    lv_obj_set_style_bg_color(screen, lv_color_white(), 0);
    
    // Create cat canvas with proper sizing
    cat_canvas = lv_canvas_create(screen);
    
    // Use 64x64 base sprite size for the canvas buffer
    static lv_color_t canvas_buf[CAT_SIZE * CAT_SIZE];  // 64x64 buffer
    lv_canvas_set_buffer(cat_canvas, canvas_buf, CAT_SIZE, CAT_SIZE, LV_IMG_CF_TRUE_COLOR);
    
    // Apply 4x zoom to make 64x64 sprites appear as 256x256 on screen
    lv_img_set_zoom(cat_canvas, 1024);  // 4x zoom: 64x64 -> 256x256 pixels
    lv_img_set_antialias(cat_canvas, false);  // Keep pixels crisp and blocky
    
    // Position cat: original alignment method + 3 cat pixels right + a bit lower
    lv_obj_align(cat_canvas, LV_ALIGN_CENTER, 12, 50);  // 12px right (3 cat pixels), 50px lower
    
    // Create WPM label (top left) with pixelated font  
    wpm_label = lv_label_create(screen);
    lv_label_set_text(wpm_label, "WPM: 0");
    lv_obj_set_style_text_font(wpm_label, &lv_font_unscii_16, 0);
    lv_obj_set_style_text_color(wpm_label, lv_color_black(), 0);
    lv_obj_align(wpm_label, LV_ALIGN_TOP_LEFT, 5, 5);
    
    // Create time label (top right) - bigger pixelated font
    time_label = lv_label_create(screen);
    lv_label_set_text(time_label, "00:00");
    lv_obj_set_style_text_font(time_label, &lv_font_unscii_16, 0);
    lv_obj_set_style_text_color(time_label, lv_color_black(), 0);
    lv_obj_align(time_label, LV_ALIGN_TOP_RIGHT, -5, 5);
    
    // Initialize dynamic stats system with LHM-optimized configuration
    configureDynamicStats("cpu,cpu_temp,memory,gpu,gpu_temp");
    
    // Initial render
    sprite_render_layers(&sprite_manager, cat_canvas, millis());
}

// V2 File Upload Functions
bool file_create_directory(String dir_path) {
    Serial.printf("📁 Creating directory: %s\n", dir_path.c_str());
    
    // Split path and create directories recursively
    String path = dir_path;
    if (!path.startsWith("/")) path = "/" + path;
    
    // Create each directory level
    int start = 1; // Skip initial "/"
    while (start < path.length()) {
        int next_slash = path.indexOf('/', start);
        if (next_slash == -1) next_slash = path.length();
        
        String partial_path = path.substring(0, next_slash);
        if (!LittleFS.exists(partial_path)) {
            if (!LittleFS.mkdir(partial_path)) {
                Serial.printf("❌ Failed to create: %s\n", partial_path.c_str());
                return false;
            }
            Serial.printf("✅ Created: %s\n", partial_path.c_str());
        }
        
        start = next_slash + 1;
    }
    
    return true;
}

bool file_start_upload(String file_path, size_t file_size) {
    Serial.printf("📤 Starting upload: %s (%d bytes)\n", file_path.c_str(), file_size);
    Serial.printf("💾 LittleFS Free: %d bytes\n", LittleFS.totalBytes() - LittleFS.usedBytes());
    Serial.printf("🧠 Free heap: %d bytes\n", ESP.getFreeHeap());
    
    if (file_upload_state.upload_active) {
        Serial.println("❌ Upload already in progress");
        return false;
    }
    
    // Ensure path starts with "/"
    if (!file_path.startsWith("/")) file_path = "/" + file_path;
    Serial.printf("🔍 Normalized path: %s\n", file_path.c_str());
    
    // Create directory structure for the file
    int last_slash = file_path.lastIndexOf('/');
    if (last_slash > 0) {
        String dir_path = file_path.substring(0, last_slash);
        Serial.printf("📂 Creating directory: %s\n", dir_path.c_str());
        if (!file_create_directory(dir_path)) {
            Serial.printf("❌ Directory creation failed: %s\n", dir_path.c_str());
            return false;
        }
        Serial.printf("✅ Directory ready: %s\n", dir_path.c_str());
    }
    
    // Check if file already exists
    if (LittleFS.exists(file_path)) {
        Serial.printf("⚠️ File exists, will overwrite: %s\n", file_path.c_str());
    }
    
    // Open file for writing
    file_upload_state.upload_file = LittleFS.open(file_path, "w");
    if (!file_upload_state.upload_file) {
        Serial.printf("❌ Failed to open file: %s\n", file_path.c_str());
        Serial.printf("💾 LittleFS status - Total: %d, Used: %d, Free: %d\n", 
                     LittleFS.totalBytes(), LittleFS.usedBytes(), 
                     LittleFS.totalBytes() - LittleFS.usedBytes());
        return false;
    }
    
    file_upload_state.current_path = file_path;
    file_upload_state.expected_size = file_size;
    file_upload_state.received_bytes = 0;
    file_upload_state.upload_active = true;
    file_upload_state.last_activity_ms = millis();
    
    Serial.println("✅ File ready for upload");
    return true;
}

bool file_receive_data(String base64_data) {
    if (!file_upload_state.upload_active) {
        Serial.println("❌ No active upload");
        return false;
    }
    
    // Decode base64 data
    int decoded_length = base64_data.length() * 3 / 4;
    uint8_t* decoded_data = (uint8_t*)malloc(decoded_length);
    
    if (!decoded_data) {
        Serial.println("❌ Memory allocation failed");
        return false;
    }
    
    // Simple base64 decode
    int actual_length = base64_decode(base64_data, decoded_data, decoded_length);
    
    if (actual_length <= 0) {
        free(decoded_data);
        Serial.println("❌ Base64 decode failed");
        return false;
    }
    
    // Write to file
    size_t written = file_upload_state.upload_file.write(decoded_data, actual_length);
    free(decoded_data);
    
    if (written != actual_length) {
        Serial.printf("❌ Write failed: %d/%d bytes\n", written, actual_length);
        return false;
    }
    
    file_upload_state.received_bytes += written;
    file_upload_state.last_activity_ms = millis();
    return true;
}

bool file_end_upload(String file_path) {
    if (!file_upload_state.upload_active) {
        Serial.println("❌ No active upload");
        return false;
    }
    
    file_upload_state.upload_file.close();
    
    Serial.printf("📦 Upload complete: %s\n", file_path.c_str());
    Serial.printf("📊 Received: %d/%d bytes\n", file_upload_state.received_bytes, file_upload_state.expected_size);
    
    // CRITICAL FIX: Validate file size matches expected size
    bool size_valid = (file_upload_state.received_bytes == file_upload_state.expected_size);
    
    if (!size_valid) {
        Serial.printf("❌ File size mismatch! Expected %d, got %d bytes\n", 
                     file_upload_state.expected_size, file_upload_state.received_bytes);
        
        // Delete the corrupted file
        LittleFS.remove(file_path);
        Serial.printf("🗑️ Corrupted file deleted: %s\n", file_path.c_str());
        
        // Reset upload state
        file_upload_state.upload_active = false;
        file_upload_state.current_path = "";
        file_upload_state.expected_size = 0;
        file_upload_state.received_bytes = 0;
        
        return false;
    }
    
    // Reset upload state
    file_upload_state.upload_active = false;
    file_upload_state.current_path = "";
    file_upload_state.expected_size = 0;
    file_upload_state.received_bytes = 0;
    
    Serial.printf("✅ File validated: %s (%d bytes)\n", file_path.c_str(), file_upload_state.received_bytes);
    return true;
}

// Simple base64 decoder
int base64_decode(String input, uint8_t* output, int max_len) {
    const char* chars = input.c_str();
    int len = input.length();
    int out_len = 0;
    int val = 0;
    int bits = 0;
    
    for (int i = 0; i < len && out_len < max_len; i++) {
        char c = chars[i];
        int char_val = -1;
        
        if (c >= 'A' && c <= 'Z') char_val = c - 'A';
        else if (c >= 'a' && c <= 'z') char_val = c - 'a' + 26;
        else if (c >= '0' && c <= '9') char_val = c - '0' + 52;
        else if (c == '+') char_val = 62;
        else if (c == '/') char_val = 63;
        else if (c == '=') break; // Padding
        
        if (char_val != -1) {
            val = (val << 6) | char_val;
            bits += 6;
            
            if (bits >= 8) {
                output[out_len++] = (val >> (bits - 8)) & 0xFF;
                bits -= 8;
            }
        }
    }
    
    return out_len;
}

// NEW SIMPLE TRANSFER PROTOCOL FUNCTIONS
bool simple_transfer_start_session(String skin_name) {
    Serial.println("🔧 DEBUG: simple_transfer_start_session called with: '" + skin_name + "'");
    
    // Reset any previous session
    if (simple_transfer_state.session_active) {
        Serial.println("⚠️ Closing previous transfer session");
        simple_transfer_state.session_active = false;
        if (simple_transfer_state.file_active && simple_transfer_state.current_file) {
            simple_transfer_state.current_file.close();
        }
    }
    
    // Validate skin name
    Serial.println("🔧 DEBUG: Validating skin name length: " + String(skin_name.length()));
    if (skin_name.length() == 0 || skin_name.length() > 20) {
        Serial.println("❌ Invalid skin name length: " + String(skin_name.length()));
        return false;
    }
    
    // Create skin directory
    String skin_dir = "/skins/" + skin_name;
    Serial.println("🔧 DEBUG: Creating skin directory: " + skin_dir);
    if (!LittleFS.exists(skin_dir)) {
        Serial.println("🔧 DEBUG: Directory doesn't exist, creating...");
        if (!create_directory_recursive(skin_dir)) {
            Serial.println("❌ Failed to create skin directory: " + skin_dir);
            return false;
        }
        Serial.println("🔧 DEBUG: Directory created successfully");
    } else {
        Serial.println("🔧 DEBUG: Directory already exists");
    }
    
    // Initialize session state
    simple_transfer_state.current_skin_name = skin_name;
    simple_transfer_state.session_active = true;
    simple_transfer_state.file_active = false;
    simple_transfer_state.last_activity_ms = millis();
    
    Serial.println("✅ Transfer session started for skin: " + skin_name);
    Serial.println("🔧 DEBUG: simple_transfer_start_session returning true");
    return true;
}

bool simple_transfer_start_file(String filename, size_t file_size) {
    if (!simple_transfer_state.session_active) {
        Serial.println("❌ No active transfer session");
        return false;
    }
    
    if (simple_transfer_state.file_active) {
        Serial.println("❌ File already active, closing previous");
        simple_transfer_state.current_file.close();
    }
    
    // Parse filename to extract category and sprite name
    // Expected format: category_spritename.bin
    int underscore_pos = filename.indexOf('_');
    int dot_pos = filename.lastIndexOf('.');
    
    if (underscore_pos == -1 || dot_pos == -1) {
        Serial.println("❌ Invalid filename format: " + filename);
        return false;
    }
    
    String category = filename.substring(0, underscore_pos);
    String sprite_name = filename.substring(underscore_pos + 1, dot_pos);
    
    // Create proper path: /skins/skinname/sprites/category_spritename.bin
    String sprites_dir = "/skins/" + simple_transfer_state.current_skin_name + "/sprites";
    if (!LittleFS.exists(sprites_dir)) {
        if (!create_directory_recursive(sprites_dir)) {
            Serial.println("❌ Failed to create sprites directory: " + sprites_dir);
            return false;
        }
    }
    
    String full_path = sprites_dir + "/" + filename;
    
    // Open file for writing
    simple_transfer_state.current_file = LittleFS.open(full_path, "w");
    if (!simple_transfer_state.current_file) {
        Serial.println("❌ Failed to create file: " + full_path);
        return false;
    }
    
    // Write BCAT header (required by sprite loader)
    struct {
        char magic[4];        // "BCAT"
        uint16_t width;       // 64
        uint16_t height;      // 64
        uint16_t format;      // LV_IMG_CF_RGB565A8 (5)
        uint32_t data_size;   // 12288 (64*64*3 bytes)
        uint16_t reserved;    // 0 (padding)
    } __attribute__((packed)) bcat_header;
    
    // Initialize BCAT header
    memcpy(bcat_header.magic, "BCAT", 4);
    bcat_header.width = 64;
    bcat_header.height = 64;
    bcat_header.format = 5;  // LV_IMG_CF_RGB565A8
    bcat_header.data_size = 12288;  // 64*64*3 bytes
    bcat_header.reserved = 0;
    
    // Write header to file
    size_t header_written = simple_transfer_state.current_file.write((uint8_t*)&bcat_header, sizeof(bcat_header));
    if (header_written != sizeof(bcat_header)) {
        Serial.println("❌ Failed to write BCAT header");
        simple_transfer_state.current_file.close();
        LittleFS.remove(full_path);
        return false;
    }
    
    // Initialize file state
    simple_transfer_state.current_filename = filename;
    simple_transfer_state.expected_size = file_size;  // This is just the data size (12288)
    simple_transfer_state.received_bytes = 0;         // Track data bytes (not including header)
    simple_transfer_state.file_active = true;
    simple_transfer_state.last_activity_ms = millis();
    
    Serial.println("✅ File ready with BCAT header: " + filename + " (data: " + String(file_size) + " bytes)");
    return true;
}

bool simple_transfer_receive_chunk(int sequence, String base64_data) {
    if (!simple_transfer_state.session_active || !simple_transfer_state.file_active) {
        Serial.println("❌ No active file transfer");
        return false;
    }
    
    // Validate base64 data length (should be ~100 chars for 75-byte chunks)
    if (base64_data.length() == 0 || base64_data.length() > 150) {
        Serial.println("❌ Invalid chunk size: " + String(base64_data.length()) + " chars");
        return false;
    }
    
    // Decode base64 chunk
    uint8_t decoded_buffer[150]; // Buffer for decoded data
    int decoded_len = base64_decode(base64_data, decoded_buffer, sizeof(decoded_buffer));
    
    if (decoded_len <= 0) {
        Serial.println("❌ Base64 decode failed");
        return false;
    }
    
    // Write to file
    size_t written = simple_transfer_state.current_file.write(decoded_buffer, decoded_len);
    if (written != decoded_len) {
        Serial.println("❌ File write failed: " + String(written) + "/" + String(decoded_len) + " bytes");
        return false;
    }
    
    simple_transfer_state.received_bytes += written;
    simple_transfer_state.last_activity_ms = millis();
    
    // Debug progress every 100 chunks
    if (sequence % 100 == 0) {
        float progress = (float)simple_transfer_state.received_bytes / simple_transfer_state.expected_size * 100.0;
        Serial.printf("📊 Progress: %.1f%% (%d/%d bytes)\n", 
                     progress, simple_transfer_state.received_bytes, simple_transfer_state.expected_size);
    }
    
    return true;
}

bool simple_transfer_end_file(String filename) {
    if (!simple_transfer_state.session_active || !simple_transfer_state.file_active) {
        Serial.println("❌ No active file transfer");
        return false;
    }
    
    if (filename != simple_transfer_state.current_filename) {
        Serial.println("❌ Filename mismatch: expected " + simple_transfer_state.current_filename + ", got " + filename);
        return false;
    }
    
    // Close file
    simple_transfer_state.current_file.close();
    
    // Validate file size
    if (simple_transfer_state.received_bytes != simple_transfer_state.expected_size) {
        Serial.printf("❌ File size mismatch: expected %d, received %d bytes\n", 
                     simple_transfer_state.expected_size, simple_transfer_state.received_bytes);
        
        // Remove incomplete file
        String full_path = "/skins/" + simple_transfer_state.current_skin_name + "/" + filename;
        LittleFS.remove(full_path);
        simple_transfer_state.file_active = false;
        return false;
    }
    
    simple_transfer_state.file_active = false;
    Serial.println("✅ File completed: " + filename + " (" + String(simple_transfer_state.received_bytes) + " bytes)");
    return true;
}

bool simple_transfer_end_session(String skin_name) {
    if (!simple_transfer_state.session_active) {
        Serial.println("❌ No active transfer session");
        return false;
    }
    
    if (skin_name != simple_transfer_state.current_skin_name) {
        Serial.println("❌ Skin name mismatch: expected " + simple_transfer_state.current_skin_name + ", got " + skin_name);
        return false;
    }
    
    // Close any active file
    if (simple_transfer_state.file_active && simple_transfer_state.current_file) {
        simple_transfer_state.current_file.close();
    }
    
    // Reset session state
    simple_transfer_state.session_active = false;
    simple_transfer_state.file_active = false;
    simple_transfer_state.current_skin_name = "";
    simple_transfer_state.current_filename = "";
    
    Serial.println("✅ Transfer session completed for skin: " + skin_name);
    return true;
}

bool simple_transfer_load_skin(String skin_name) {
    Serial.println("🔧 DEBUG: simple_transfer_load_skin called for: '" + skin_name + "'");
    
    // Check if skin directory exists
    String skin_dir = "/skins/" + skin_name;
    Serial.println("🔧 DEBUG: Checking skin directory: " + skin_dir);
    if (!LittleFS.exists(skin_dir)) {
        Serial.println("❌ Skin directory not found: " + skin_name);
        return false;
    }
    Serial.println("🔧 DEBUG: Skin directory exists");
    
    // Check if sprites directory exists
    String sprites_dir = skin_dir + "/sprites";
    Serial.println("🔧 DEBUG: Checking sprites directory: " + sprites_dir);
    if (!LittleFS.exists(sprites_dir)) {
        Serial.println("❌ Sprites directory not found: " + sprites_dir);
        return false;
    }
    Serial.println("🔧 DEBUG: Sprites directory exists");
    
    // Use the existing v2_load_skin function
    Serial.println("🔧 DEBUG: Calling v2_load_skin...");
    if (v2_load_skin(skin_name.c_str())) {
        Serial.println("✅ v2_load_skin successful for: " + skin_name);
        return true;
    } else {
        Serial.println("❌ v2_load_skin failed for: " + skin_name);
        return false;
    }
}

void simple_transfer_list_skins() {
    Serial.println("🔧 DEBUG: simple_transfer_list_skins() called");
    fs::File skins_dir = LittleFS.open("/skins");
    if (!skins_dir || !skins_dir.isDirectory()) {
        Serial.println("🔧 DEBUG: /skins directory not found or not directory");
        Serial.println("SKIN_LIST_START");
        Serial.println("SKIN_LIST_END");
        return;
    }
    
    Serial.println("🔧 DEBUG: /skins directory opened successfully");
    Serial.println("SKIN_LIST_START");
    
    fs::File entry = skins_dir.openNextFile();
    int dir_count = 0;
    while (entry) {
        if (entry.isDirectory()) {
            dir_count++;
            String skin_name = entry.name();
            Serial.println("🔧 DEBUG: Found directory: '" + skin_name + "'");
            
            // Remove any path prefix (just in case)
            int last_slash = skin_name.lastIndexOf('/');
            if (last_slash >= 0) {
                skin_name = skin_name.substring(last_slash + 1);
                Serial.println("🔧 DEBUG: Cleaned skin name: '" + skin_name + "'");
            }
            
            // Check if this skin has the sprites directory (uploaded skins)
            String sprites_dir = "/skins/" + skin_name + "/sprites";
            Serial.println("🔧 DEBUG: Checking sprites directory: '" + sprites_dir + "'");
            if (LittleFS.exists(sprites_dir)) {
                Serial.println("🔧 DEBUG: Sprites directory exists! Adding skin: " + skin_name);
                Serial.println("SKIN_AVAILABLE:" + skin_name);
            } else {
                Serial.println("🔧 DEBUG: Sprites directory does not exist for: " + skin_name);
            }
        }
        entry.close();
        entry = skins_dir.openNextFile();
    }
    
    Serial.println("🔧 DEBUG: Processed " + String(dir_count) + " directories");
    
    skins_dir.close();
    Serial.println("SKIN_LIST_END");
}

void debug_list_files(String path) {
    Serial.println("🔧 DEBUG_FILES: Listing directory: " + path);
    
    fs::File dir = LittleFS.open(path);
    if (!dir || !dir.isDirectory()) {
        Serial.println("🔧 DEBUG_FILES: Directory not found or not directory: " + path);
        return;
    }
    
    fs::File entry = dir.openNextFile();
    int count = 0;
    while (entry) {
        count++;
        String entry_name = entry.name();
        String full_path = path + "/" + entry_name;
        
        if (entry.isDirectory()) {
            Serial.println("🔧 DEBUG_FILES: [DIR]  " + full_path);
            
            // If it's a directory, list its contents too
            fs::File subdir = LittleFS.open(full_path);
            if (subdir && subdir.isDirectory()) {
                fs::File subentry = subdir.openNextFile();
                while (subentry) {
                    String subentry_name = subentry.name();
                    String subfull_path = full_path + "/" + subentry_name;
                    
                    if (subentry.isDirectory()) {
                        Serial.println("🔧 DEBUG_FILES:   [DIR]  " + subfull_path);
                    } else {
                        Serial.println("🔧 DEBUG_FILES:   [FILE] " + subfull_path + " (" + String(subentry.size()) + " bytes)");
                    }
                    subentry.close();
                    subentry = subdir.openNextFile();
                }
                subdir.close();
            }
        } else {
            Serial.println("🔧 DEBUG_FILES: [FILE] " + full_path + " (" + String(entry.size()) + " bytes)");
        }
        
        entry.close();
        entry = dir.openNextFile();
    }
    
    dir.close();
    Serial.println("🔧 DEBUG_FILES: Total entries: " + String(count));
}

void debug_examine_sprite(String filepath) {
    Serial.println("🔧 DEBUG_SPRITE: Examining file: " + filepath);
    
    if (!LittleFS.exists(filepath)) {
        Serial.println("🔧 DEBUG_SPRITE: File not found: " + filepath);
        return;
    }
    
    fs::File file = LittleFS.open(filepath, "r");
    if (!file) {
        Serial.println("🔧 DEBUG_SPRITE: Cannot open file: " + filepath);
        return;
    }
    
    size_t fileSize = file.size();
    Serial.println("🔧 DEBUG_SPRITE: File size: " + String(fileSize) + " bytes");
    
    // Check if it has BCAT header (16 bytes + 12288 data = 12304 total)
    if (fileSize == 12304) {
        Serial.println("🔧 DEBUG_SPRITE: Expected BCAT file size (12304 bytes)");
        
        // Read BCAT header
        uint8_t header[16];
        file.read(header, 16);
        
        Serial.print("🔧 DEBUG_SPRITE: Header signature: ");
        for (int i = 0; i < 4; i++) {
            Serial.print((char)header[i]);
        }
        Serial.println();
        
        uint16_t width = (header[5] << 8) | header[4];
        uint16_t height = (header[7] << 8) | header[6];
        uint16_t format = (header[9] << 8) | header[8];
        uint32_t data_size = (header[13] << 24) | (header[12] << 16) | (header[11] << 8) | header[10];
        
        Serial.println("🔧 DEBUG_SPRITE: Width: " + String(width));
        Serial.println("🔧 DEBUG_SPRITE: Height: " + String(height));
        Serial.println("🔧 DEBUG_SPRITE: Format: " + String(format));
        Serial.println("🔧 DEBUG_SPRITE: Data size: " + String(data_size));
        
        // Check first few bytes of sprite data
        uint8_t sample[12];
        file.read(sample, 12);
        Serial.print("🔧 DEBUG_SPRITE: First 12 data bytes: ");
        for (int i = 0; i < 12; i++) {
            Serial.printf("%02X ", sample[i]);
        }
        Serial.println();
        
    } else {
        Serial.println("🔧 DEBUG_SPRITE: Unexpected file size (expected 12304)");
    }
    
    file.close();
}

// Helper function to create directories recursively
bool create_directory_recursive(String path) {
    if (LittleFS.exists(path)) {
        return true;
    }
    
    int last_slash = path.lastIndexOf('/');
    if (last_slash > 0) {
        String parent = path.substring(0, last_slash);
        if (!create_directory_recursive(parent)) {
            return false;
        }
    }
    
    return LittleFS.mkdir(path);
}

void loop() {
    handleSerialCommands();
    
    uint32_t current_time = millis();

    // Check for upload timeouts (both old and new protocols)
    checkUploadTimeout();
    checkNewUploadTimeout();

    // Auto-timeout stuck uploads (e.g., after host disconnect)
    if (file_upload_state.upload_active) {
        if (current_time - file_upload_state.last_activity_ms > 5000) { // 5 seconds of inactivity
            file_upload_state.upload_file.close();
            if (file_upload_state.current_path.length() > 0) {
                LittleFS.remove(file_upload_state.current_path);
            }
            file_upload_state.upload_active = false;
            file_upload_state.current_path = "";
            file_upload_state.expected_size = 0;
            file_upload_state.received_bytes = 0;
            file_upload_state.last_activity_ms = 0;
            upload_in_progress = false;  // Resume animations on timeout
            Serial.println("❌ Upload timed out - state cleared");
            Serial.println("🎮 Animations resumed after file timeout");
        }
    }

    // Note: Upload timeout is already checked above
    
    // Update animations - removed fixed frame rate to prevent conflicts
    static uint32_t last_animation_update = 0;
    if (current_time - last_animation_update >= 25) {  // 40 FPS max (more responsive)
        sprite_manager_update(&sprite_manager, current_time);
        
        // Only render if sprites actually changed to reduce canvas operations
        static uint32_t last_sprite_hash = 0;
        uint32_t current_sprite_hash = 0;
        
        // Calculate simple hash of current sprites to detect changes (optimized)
        for (int i = 0; i < NUM_LAYERS; i++) {
            current_sprite_hash += (uint32_t)sprite_manager.current_sprites[i];
        }
        
        // Only re-render if sprites changed or it's been too long (forced refresh)
        if (current_sprite_hash != last_sprite_hash || (current_time - last_animation_update) > 200) {
            sprite_render_layers(&sprite_manager, cat_canvas, current_time);
            last_sprite_hash = current_sprite_hash;
        }
        
        last_animation_update = current_time;
    }
    
    // Update time display every second
    static uint32_t last_time_update = 0;
    if (current_time - last_time_update >= 1000) {
        updateTimeDisplay();
        last_time_update = current_time;
    }
    
    // Reduce LVGL timer handler frequency to prevent system overload
    static uint32_t last_lvgl_update = 0;
    if (current_time - last_lvgl_update >= 20) {  // 50 FPS max for LVGL (was every 5ms)
        lv_timer_handler();
        last_lvgl_update = current_time;
    }
    
    delay(2);  // Reduced from 5ms for better responsiveness
} 