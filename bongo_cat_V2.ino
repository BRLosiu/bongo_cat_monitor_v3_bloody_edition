#include <Arduino.h>
#include <lvgl.h>
#include <TFT_eSPI.h>
#include <WiFi.h>
#include <stdio.h>
#include <stdlib.h>
#include <ctype.h>
#include <EEPROM.h>
#include <FS.h>
#if defined(ARDUINO_ARCH_ESP32)
#include <esp32-hal-ledc.h>
#endif
#include <string>
#include "Free_Fonts.h"
#include "animations_sprites.h"
#include "v2_sprite_loader.h"  // V2 Dynamic Sprite System
#include "elements_registry.h"
#include "skins_registry.h"
#include "bars_screen.h"
#include "custom_outfit.h"
#include "pets.h"
#include "pets_data.h"

// Told to the app, which offers only what this program can do.
// 3 = bars screen and custom outfits
// 4 = also the orange cat and the light screen
// 5 = also the number of pressed keys instead of the uptime
// 6 = also the dragon fur
// 7 = paws drawn over the outfit
// 8 = also pets (animals shown instead of the cat)
// 9 = also colour versions of the little dragon
// 10 = also a chosen number about typing beside the clock with the day's best speed, and cheering for a record
// 11 = also the user's own colours of the wall and the desk
// 12 = the dark theme in colours that stay apart on the cats' own screens
// 13 = the sparks of fast typing are really drawn (they used to be wiped before each drawing), in the colour of the texts
// 14 = the cat falls asleep with the app running, and is not left with a paw on the keys after fast typing;
//      bars alone on the screen (no clock, no typing number) are redrawn when their numbers change
// 15 = pets get the cat's own, larger sparks of fast typing (their smaller ones could not be seen on the screen)
// 16 = the dark theme with a black wall, a deeper orange desk and a blue line around the bars (measured with a camera)
#define FIRMWARE_LEVEL 16

#ifndef CAT_SIZE
#define CAT_SIZE 64   // Base sprite size
#endif

// Display settings
#define SCREEN_WIDTH 240
#define SCREEN_HEIGHT 320

static const uint8_t BACKLIGHT_BRIGHTNESS_MIN = 0;
static const uint8_t BACKLIGHT_BRIGHTNESS_MAX = 255;
static const uint8_t BACKLIGHT_DEFAULT_BRIGHTNESS = BACKLIGHT_BRIGHTNESS_MAX;
static const uint8_t BACKLIGHT_DIM_PERCENT = 20;
static const uint16_t BACKLIGHT_DIM_TIMEOUT_DEFAULT_MINUTES = 5;
static const uint16_t BACKLIGHT_DIM_TIMEOUT_MIN_MINUTES = 0;
static const uint16_t BACKLIGHT_DIM_TIMEOUT_MAX_MINUTES = 240;

// Configuration settings structure
struct BongoCatSettings {
    bool show_wpm = true;
    bool show_time = true;
    bool time_format_24h = true;
    bool brightness_initialized = false;
    int sleep_timeout_minutes = 5;
    float animation_sensitivity = 1.0;
    uint8_t backlight_brightness = BACKLIGHT_DEFAULT_BRIGHTNESS;
    uint16_t backlight_dim_timeout_minutes = BACKLIGHT_DIM_TIMEOUT_DEFAULT_MINUTES;
    uint32_t checksum = 0;  // For validation
}; 

// EEPROM settings
#define SETTINGS_ADDRESS 0
#define SETTINGS_SIZE sizeof(BongoCatSettings)
#define EEPROM_SIZE 512  // ESP32 EEPROM size
static const uint8_t SETTINGS_VERSION = 3;
static const int SETTINGS_VERSION_ADDRESS = SETTINGS_ADDRESS + SETTINGS_SIZE;
// Kept apart from the settings above, so that adding it does not reset them
static const int SCREEN_STYLE_ADDRESS = SETTINGS_VERSION_ADDRESS + 1;
static const uint8_t SCREEN_STYLE_CLASSIC = 1; // Only versions 1.4 and 1.5 of the app offered it
static const uint8_t SCREEN_STYLE_LIGHT = 2;   // Anything else means dark

// Global settings instance
BongoCatSettings settings;

TFT_eSPI tft = TFT_eSPI();

static uint8_t current_backlight_brightness = BACKLIGHT_DEFAULT_BRIGHTNESS;
static bool backlight_is_dimmed = false;
static uint32_t last_user_activity_ms = 0;

#if defined(TFT_BACKLIGHT_ON)
#if (TFT_BACKLIGHT_ON == LOW)
static const int BACKLIGHT_ON_LEVEL = LOW;
static const int BACKLIGHT_OFF_LEVEL = HIGH;
#else
static const int BACKLIGHT_ON_LEVEL = HIGH;
static const int BACKLIGHT_OFF_LEVEL = LOW;
#endif
#else
static const int BACKLIGHT_ON_LEVEL = HIGH;
static const int BACKLIGHT_OFF_LEVEL = LOW;
#endif

#if defined(ARDUINO_ARCH_ESP32) && defined(TFT_BL)
static const int BACKLIGHT_PWM_CHANNEL = 4;
static const uint32_t BACKLIGHT_PWM_FREQUENCY = 20000; // 20kHz to avoid visible flicker
static const uint8_t BACKLIGHT_PWM_RESOLUTION = 8;
static bool backlight_pwm_ready = false;
#endif

void initBacklightControl();
void applyBacklightBrightness(uint8_t brightness);
void refreshBacklightOutput();
uint8_t computeDimmedBrightness(uint8_t baseBrightness);
void setBacklightDimmed(bool dimmed);
void noteUserActivity(uint32_t now);
void updateBacklightAutoDim(uint32_t now);

// LVGL display buffer - CRITICAL FIX: Increased from 2,400 to 24,000 pixels
static lv_disp_draw_buf_t draw_buf;
static lv_color_t buf[SCREEN_WIDTH * 100];  // 24,000 pixels (31% of 240x320 screen)

// Animation system with sprites
sprite_manager_t sprite_manager;
lv_obj_t * cat_canvas = NULL;
static bool force_render = false; // Draw the cat again although its sprites are the same

// Per-layer image-byte-swap (for assets exported with opposite endianness)
static bool g_layerSwap[NUM_LAYERS] = { false };
static const lv_img_dsc_t* g_lastSprite[NUM_LAYERS] = { nullptr };
static lv_img_dsc_t g_swappedDesc[NUM_LAYERS];
static uint8_t* g_swappedBuf[NUM_LAYERS] = { nullptr };
static size_t g_swappedSize[NUM_LAYERS] = { 0 };

static void refreshSkinSprites();

static const lv_img_dsc_t* maybeSwapSpriteForLayer(int layer, const lv_img_dsc_t* src) {
    if (!src || layer < 0 || layer >= NUM_LAYERS) return src;
    if (!g_layerSwap[layer]) return src;
    if (!skins_sprite_requires_byte_swap(src)) {
        g_lastSprite[layer] = nullptr;
        return src;
    }
    if (!(src->header.cf == LV_IMG_CF_TRUE_COLOR ||
          src->header.cf == LV_IMG_CF_TRUE_COLOR_ALPHA ||
          src->header.cf == LV_IMG_CF_RGB565A8)) {
        return src; // only swap 16-bit true color formats
    }

    if (g_lastSprite[layer] != src || g_swappedSize[layer] < src->data_size) {
        if (g_swappedBuf[layer]) { free(g_swappedBuf[layer]); g_swappedBuf[layer] = nullptr; }
        g_swappedBuf[layer] = (uint8_t*)malloc(src->data_size);
        if (!g_swappedBuf[layer]) return src; // OOM fallback
        g_swappedSize[layer] = src->data_size;
        g_lastSprite[layer] = src;

        memcpy(g_swappedBuf[layer], src->data, src->data_size);

        size_t total_px = (size_t)src->header.w * (size_t)src->header.h;
        if (src->header.cf == LV_IMG_CF_TRUE_COLOR_ALPHA) {
            const size_t bpp = LV_IMG_PX_SIZE_ALPHA_BYTE;
            for (size_t p = 0; p < total_px; ++p) {
                size_t base = p * bpp;
                uint8_t t = g_swappedBuf[layer][base];
                g_swappedBuf[layer][base] = g_swappedBuf[layer][base + 1];
                g_swappedBuf[layer][base + 1] = t;
            }
        } else {
            size_t color_len = src->data_size;
            if (src->header.cf == LV_IMG_CF_RGB565A8) {
                size_t alpha_len = total_px;
                if (src->data_size > alpha_len) color_len = src->data_size - alpha_len; else color_len = 0;
            }
            for (size_t i = 0; i + 1 < color_len; i += 2) {
                uint8_t t = g_swappedBuf[layer][i];
                g_swappedBuf[layer][i] = g_swappedBuf[layer][i + 1];
                g_swappedBuf[layer][i + 1] = t;
            }
        }

        g_swappedDesc[layer] = *src;
        g_swappedDesc[layer].data = g_swappedBuf[layer];
    }
    return &g_swappedDesc[layer];
}

static void refreshSkinSprites() {
    // Body depends on ear twitch animation state
    if (sprite_manager.ear_twitching) {
        sprite_manager.current_sprites[LAYER_BODY] = v2_get_sprite(SPRITE_BODYEARTWITCH);
    } else {
        sprite_manager.current_sprites[LAYER_BODY] = v2_get_sprite(SPRITE_STANDARDBODY1);
    }

    // Table remains constant but ensure pointer refreshed
    sprite_manager.current_sprites[LAYER_TABLE] = v2_get_sprite(SPRITE_TABLE1);

    // Determine appropriate face sprite
    if (sprite_manager.blinking) {
        sprite_manager.current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_BLINK_FACE);
    } else if (sprite_manager.current_state == ANIM_STATE_IDLE_STAGE3 ||
               sprite_manager.current_state == ANIM_STATE_IDLE_STAGE4) {
        sprite_manager.current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_SLEEPY_FACE);
    } else if (sprite_manager.is_streak_mode &&
               (sprite_manager.paw_animation_active || sprite_manager.current_state == ANIM_STATE_TYPING_STREAK)) {
        sprite_manager.current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_HAPPY_FACE);
    } else {
        sprite_manager.current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_STOCK_FACE);
    }

    // Refresh paw sprite based on current animation frame/state
    if (sprite_manager.paw_animation_active) {
        uint8_t frame = sprite_manager.paw_frame % 4;
        switch (frame) {
            case 0:
                sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_LEFTPAWDOWN);
                break;
            case 1:
                sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);
                break;
            case 2:
                sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_RIGHTPAWDOWN);
                break;
            default:
                sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);
                break;
        }
    } else if (sprite_manager.current_state == ANIM_STATE_IDLE_STAGE1) {
        sprite_manager.current_sprites[LAYER_PAWS] = v2_get_sprite(SPRITE_TWOPAWSUP);
    } else {
        sprite_manager.current_sprites[LAYER_PAWS] = NULL;
    }
}

uint32_t last_frame_time = 0;
bool animation_paused = false;

// Enhanced animation control
bool python_control_mode = true;  // Python controls idle progression
uint32_t last_command_time = 0;   // Track when last command received
#define TYPING_TIMEOUT_MS 2000    // Stop typing animation after 2 seconds of no commands
#define PYTHON_TIMEOUT_MS 5000    // Fall back to auto mode after 5 seconds

// Simplified animation performance (removed aggressive frame limiting)
uint32_t frame_skip_counter = 0;

// System stats display
lv_obj_t * screen = NULL;

// Global UI elements (must be available regardless of legacy upload feature)
lv_obj_t * wpm_label = NULL;
lv_obj_t * time_label = NULL;

// Stats data
int wpm_speed = 0;
// What stands beside the clock on the bars screen: its name and the number as the app wants it shown
// (empty: the typing speed, which changes with every key and comes on its own), and the best speed of the day
char typing_label[6] = "WPM";
char typing_value[8] = "";
int typing_top = -1; // -1: none, the speed stands alone as it always did

// Cheering for a beaten record: for a moment the cat (or the pet) is happy, throws both paws up with sparks and hops
const uint32_t CHEER_MS = 2400;
const uint32_t CHEER_STEP_MS = 150;
uint32_t cheer_started = 0;
bool cheer_on = false;
static bool cheerActive() {
    if (cheer_on && millis() - cheer_started >= CHEER_MS) cheer_on = false;
    return cheer_on;
}
static int cheerStep() { return (millis() - cheer_started) / CHEER_STEP_MS; }
// Up for two steps, down for two, four hops in all; in dots of the cat's picture (negative is up)
static int cheerLift() { return cheerActive() && cheerStep() % 4 < 2 ? -2 : 0; }

// What was drawn last, for RENDERED?: the way to check from the computer what the screen shows
static const lv_img_dsc_t* rendered_face = NULL;
static const lv_img_dsc_t* rendered_paws = NULL;
static const lv_img_dsc_t* rendered_effect = NULL;

static bool isSpark(const lv_img_dsc_t* sprite) {
    return sprite && (sprite == v2_get_sprite(SPRITE_LEFT_CLICK_EFFECT) || sprite == v2_get_sprite(SPRITE_RIGHT_CLICK_EFFECT));
}
// The colour the sparks are drawn in, or bars::NO_COLOR for their own (on the author's classic screen)
static uint32_t sparkColor() { return barsScreenVisible() ? barsScreenTextColor() : bars::NO_COLOR; }
String current_time_str = "00:00";
bool time_initialized = false;  // Track if we've received time from Electron

static bool isDigitsOnly(const String& value) {
    if (value.length() == 0) {
        return false;
    }
    for (size_t i = 0; i < value.length(); ++i) {
        if (!isdigit(static_cast<unsigned char>(value[i]))) {
            return false;
        }
    }
    return true;
}

static bool parseTimeComponents(const String& raw, int& hourOut, int& minuteOut) {
    String trimmed = raw;
    trimmed.trim();
    int colonIndex = trimmed.indexOf(':');
    if (colonIndex < 1 || colonIndex > 2) {
        return false;
    }

    String hourPart = trimmed.substring(0, colonIndex);
    String minutePart = trimmed.substring(colonIndex + 1);

    if (!isDigitsOnly(hourPart)) {
        return false;
    }

    // Trim any trailing spaces or suffixes after minutes
    int nonDigitIndex = -1;
    for (size_t i = 0; i < minutePart.length(); ++i) {
        if (!isdigit(static_cast<unsigned char>(minutePart[i]))) {
            nonDigitIndex = static_cast<int>(i);
            break;
        }
    }
    if (nonDigitIndex >= 0) {
        minutePart = minutePart.substring(0, nonDigitIndex);
    }
    if (minutePart.length() > 2) {
        minutePart = minutePart.substring(0, 2);
    }
    if (!isDigitsOnly(minutePart)) {
        return false;
    }

    int hourCandidate = hourPart.toInt();
    int minuteCandidate = minutePart.toInt();
    if (hourCandidate < 0 || hourCandidate > 23) {
        return false;
    }
    if (minuteCandidate < 0 || minuteCandidate > 59) {
        return false;
    }

    hourOut = hourCandidate;
    minuteOut = minuteCandidate;
    return true;
}

// Security: Upload coordination
bool upload_in_progress = false;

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
    tft.pushColors((uint16_t*)&color_p->full, w * h, false);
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
    STAT_UPTIME = 8, // Only the classic screen shows it
    STAT_KEYS = 9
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
    config.trim();

    static String lastConfig = "";

    if (config.length() == 0) {
        if (lastConfig.length() > 0) {
            Serial.println("🧹 Clearing dynamic stats configuration");
            lastConfig = "";
            clearDynamicStats();
            activeDynamicStatsCount = 0;
        }
        return;
    }
    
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
    } else if (statName == "keys") {
        dynamicStatsArray[index].type = STAT_KEYS;
        dynamicStatsArray[index].label = "KEYS";
        dynamicStatsArray[index].unit = "";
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
            if (barsScreenVisible()) lv_obj_add_flag(dynamicStatsArray[i].label_obj, LV_OBJ_FLAG_HIDDEN);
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
        case STAT_KEYS:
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
    if (!time_label) {
        return;
    }

    int hour24 = 0;
    int minute = 0;
    if (!parseTimeComponents(current_time_str, hour24, minute)) {
        return;
    }

    char formatted[12] = {0};
    if (!settings.time_format_24h) {
        const bool isPM = hour24 >= 12;
        int hour12 = hour24 % 12;
        if (hour12 == 0) {
            hour12 = 12;
        }
        snprintf(formatted, sizeof(formatted), "%d:%02d %s", hour12, minute, isPM ? "PM" : "AM");
    } else {
        snprintf(formatted, sizeof(formatted), "%02d:%02d", hour24, minute);
    }

    lv_label_set_text(time_label, formatted);

    if (!time_initialized) {
        Serial.print("🕐 Time initialized: ");
        Serial.println(formatted);
        time_initialized = true;
    }
}

void applyBacklightBrightness(uint8_t brightness) {
    current_backlight_brightness = brightness;
#if defined(TFT_BL)
#if defined(ARDUINO_ARCH_ESP32)
    if (backlight_pwm_ready) {
        const uint32_t maxDuty = (1U << BACKLIGHT_PWM_RESOLUTION) - 1;
        uint32_t duty = ((uint32_t)brightness * maxDuty) / BACKLIGHT_BRIGHTNESS_MAX;
#if defined(TFT_BACKLIGHT_ON) && (TFT_BACKLIGHT_ON == LOW)
        duty = maxDuty - duty;
#endif
        ledcWriteChannel(BACKLIGHT_PWM_CHANNEL, duty);
        return;
    }
#endif
    pinMode(TFT_BL, OUTPUT);
    digitalWrite(TFT_BL, (brightness > 0) ? BACKLIGHT_ON_LEVEL : BACKLIGHT_OFF_LEVEL);
#else
    (void)brightness;
#endif
}

uint8_t computeDimmedBrightness(uint8_t baseBrightness) {
    if (baseBrightness == 0) return 0;
    uint32_t scaled = (uint32_t)baseBrightness * BACKLIGHT_DIM_PERCENT;
    uint8_t dimmed = (uint8_t)((scaled + 50) / 100);
    if (dimmed == 0 && baseBrightness > 0) dimmed = 1;
    if (dimmed > baseBrightness) dimmed = baseBrightness;
    return dimmed;
}

void refreshBacklightOutput() {
    uint8_t target = backlight_is_dimmed
        ? computeDimmedBrightness(settings.backlight_brightness)
        : settings.backlight_brightness;
    applyBacklightBrightness(target);
}

void setBacklightDimmed(bool dimmed) {
    if (dimmed == backlight_is_dimmed) return;
    backlight_is_dimmed = dimmed;
    refreshBacklightOutput();
    if (dimmed) {
        Serial.println("💡 Auto-dim active: backlight reduced to 20%");
    } else {
        Serial.println("💡 Backlight restored to saved level");
    }
}

void noteUserActivity(uint32_t now) {
    last_user_activity_ms = now;
    if (backlight_is_dimmed) {
        setBacklightDimmed(false);
    }
}

void updateBacklightAutoDim(uint32_t now) {
    uint16_t timeoutMinutes = settings.backlight_dim_timeout_minutes;
    if (timeoutMinutes == 0) {
        if (backlight_is_dimmed) {
            setBacklightDimmed(false);
        }
        return;
    }

    uint32_t timeoutMs = (uint32_t)timeoutMinutes * 60000UL;
    if (!backlight_is_dimmed) {
        uint32_t elapsed = now - last_user_activity_ms;
        if (elapsed >= timeoutMs) {
            setBacklightDimmed(true);
        }
    }
}

void initBacklightControl() {
#if defined(TFT_BL)
    pinMode(TFT_BL, OUTPUT);
    digitalWrite(TFT_BL, (settings.backlight_brightness > BACKLIGHT_BRIGHTNESS_MIN) ? BACKLIGHT_ON_LEVEL : BACKLIGHT_OFF_LEVEL);
#if defined(ARDUINO_ARCH_ESP32)
    bool attached = ledcAttachChannel(TFT_BL, BACKLIGHT_PWM_FREQUENCY, BACKLIGHT_PWM_RESOLUTION, BACKLIGHT_PWM_CHANNEL);
    if (attached) {
        backlight_pwm_ready = true;
        Serial.printf("💡 LEDC configured (freq=%lu Hz, resolution=%u-bit, channel=%d)\n",
                      static_cast<unsigned long>(BACKLIGHT_PWM_FREQUENCY),
                      static_cast<unsigned int>(BACKLIGHT_PWM_RESOLUTION),
                      BACKLIGHT_PWM_CHANNEL);
    } else {
        backlight_pwm_ready = false;
        Serial.println("❌ LEDC attach failed; using digital backlight control");
    }
#endif
#endif
    backlight_is_dimmed = false;
    refreshBacklightOutput();
    last_user_activity_ms = millis();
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
    if (s->backlight_brightness < BACKLIGHT_BRIGHTNESS_MIN || s->backlight_brightness > BACKLIGHT_BRIGHTNESS_MAX) return false;
    if (s->backlight_dim_timeout_minutes < BACKLIGHT_DIM_TIMEOUT_MIN_MINUTES || 
        s->backlight_dim_timeout_minutes > BACKLIGHT_DIM_TIMEOUT_MAX_MINUTES) return false;
    
    // Check if checksum matches
    uint32_t expected_checksum = calculateChecksum(s);
    return (s->checksum == expected_checksum);
}

void saveSettings() {
    settings.checksum = calculateChecksum(&settings);
    EEPROM.put(SETTINGS_ADDRESS, settings);
    EEPROM.write(SETTINGS_VERSION_ADDRESS, SETTINGS_VERSION);
    EEPROM.commit();
    Serial.print("💾 Settings saved to EEPROM (schema v");
    Serial.print(static_cast<int>(SETTINGS_VERSION));
    Serial.println(")");
}

void loadSettings() {
    BongoCatSettings temp_settings;
    EEPROM.get(SETTINGS_ADDRESS, temp_settings);

    uint8_t stored_version = EEPROM.read(SETTINGS_VERSION_ADDRESS);
    bool versionMismatch = (stored_version != SETTINGS_VERSION);

    if (!versionMismatch && validateSettings(&temp_settings)) {
        settings = temp_settings;
        Serial.print("📂 Settings loaded from EEPROM (schema v");
        Serial.print(static_cast<int>(stored_version));
        Serial.println(")");

        if (!settings.brightness_initialized) {
            Serial.println("💡 Brightness not initialized - forcing default level (100%)");
            settings.backlight_brightness = BACKLIGHT_DEFAULT_BRIGHTNESS;
            settings.brightness_initialized = true;
            saveSettings();
        }

        if (settings.backlight_brightness <= BACKLIGHT_BRIGHTNESS_MIN) {
            Serial.println("⚠️ Stored brightness was 0 - restoring to full brightness");
            settings.backlight_brightness = BACKLIGHT_DEFAULT_BRIGHTNESS;
            settings.brightness_initialized = true;
            saveSettings();
        }

        backlight_is_dimmed = false;
        refreshBacklightOutput();
        last_user_activity_ms = millis();
        // Note: updateDisplayVisibility() will be called after UI creation
    } else {
        if (versionMismatch) {
            Serial.print("⚠️ Settings schema mismatch (found v");
            Serial.print(static_cast<int>(stored_version));
            Serial.print(", expected v");
            Serial.print(static_cast<int>(SETTINGS_VERSION));
            Serial.println(") - resetting to defaults");
        } else {
            Serial.println("⚠️ Invalid settings in EEPROM, using defaults");
        }
        resetSettings();
        saveSettings();
    }
}

void resetSettings() {
    // Reset to default values
    settings.show_wpm = true;
    settings.show_time = true;
    settings.time_format_24h = true;
    settings.sleep_timeout_minutes = 5;
    settings.animation_sensitivity = 1.0;
    settings.backlight_brightness = BACKLIGHT_DEFAULT_BRIGHTNESS;
    settings.backlight_dim_timeout_minutes = BACKLIGHT_DIM_TIMEOUT_DEFAULT_MINUTES;
    settings.brightness_initialized = true;
    settings.checksum = calculateChecksum(&settings);
    
    backlight_is_dimmed = false;
    refreshBacklightOutput();
    last_user_activity_ms = millis();

    Serial.println("🔄 Settings reset to factory defaults");
    // Note: updateDisplayVisibility() will be called after UI creation if needed
}

void updateDisplayVisibility() {
    // Show/hide labels based on settings (only if UI is created)
    // CPU/RAM now handled by dynamic stats system
    
    if (wpm_label) {
        if (settings.show_wpm && !barsScreenVisible()) {
            lv_obj_clear_flag(wpm_label, LV_OBJ_FLAG_HIDDEN);
        } else {
            lv_obj_add_flag(wpm_label, LV_OBJ_FLAG_HIDDEN);
        }

    }
    
    if (time_label) {
        if (settings.show_time && !barsScreenVisible()) {
            lv_obj_clear_flag(time_label, LV_OBJ_FLAG_HIDDEN);
        } else {
            lv_obj_add_flag(time_label, LV_OBJ_FLAG_HIDDEN);
        }

    }
}

// Switch between the bars and the classic screen
void setScreenStyle(bool bars) {
    barsScreenShow(bars);
    for (int i = 0; i < MAX_DYNAMIC_STATS; i++) {
        lv_obj_t* label = dynamicStatsArray[i].label_obj;
        if (!label) continue;
        if (bars) lv_obj_add_flag(label, LV_OBJ_FLAG_HIDDEN);
        else lv_obj_clear_flag(label, LV_OBJ_FLAG_HIDDEN);
    }
    updateDisplayVisibility();
    // The bars leave more room above the cat
    lv_obj_align(cat_canvas, LV_ALIGN_CENTER, 12, bars ? 62 : 50);
    petPlace(bars);
    force_render = true;
    refreshBars();
}

// Hand the current values over to the bars screen
void refreshBars() {
    BarsData data;
    parseTimeComponents(current_time_str, data.hour, data.minute);
    data.showTime = settings.show_time;
    data.hours24 = settings.time_format_24h;
    data.showWpm = settings.show_wpm;
    data.wpm = wpm_speed;
    strlcpy(data.typingLabel, typing_label, sizeof(data.typingLabel));
    strlcpy(data.typingValue, typing_value, sizeof(data.typingValue));
    data.top = typing_top;
    for (int i = 0; i < activeDynamicStatsCount; i++) {
        const int value = max(0L, dynamicStatsArray[i].value.toInt());
        switch (dynamicStatsArray[i].type) {
            case STAT_CPU: data.cpu = value; break;
            case STAT_CPU_TEMP: data.cpuTemp = value; break;
            case STAT_MEMORY: data.ram = value; break;
            case STAT_GPU: data.gpu = value; break;
            case STAT_GPU_TEMP: data.gpuTemp = value; break;
            case STAT_KEYS: data.keys = value; break;
            default: break;
        }
    }
    barsScreenUpdate(data);
}

// Safe serial command reading to prevent buffer overflow
String readSerialCommandSafe() {
    String command = "";
    uint32_t start_time = millis();
    const uint32_t TIMEOUT_MS = 5000; // 5 second timeout
    const size_t MAX_COMMAND_LENGTH = 4096; // Increased to support larger upload frames
    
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
        
        // DEBUG: Log all received commands, except for the long rows of a custom outfit
        if (!command.startsWith("OUTFIT:")) {
            Serial.println("🔧 DEBUG: Received command: '" + command + "'");
        }
        
        uint32_t current_time = millis();
        last_command_time = current_time;  // Update command timestamp
        python_control_mode = true;        // Ensure Electron control is active
        auto markActivity = [&]() { noteUserActivity(current_time); };
        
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
            markActivity();
        } else if (command == "STOP") {
            // Explicit stop command - better than IDLE
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            sprite_manager.idle_progression_enabled = false; // Keep disabled until IDLE_START
            python_control_mode = true;
            last_command_time = current_time;
            Serial.println("🛑 Received STOP command");
            markActivity();
            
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
            markActivity();
        } else if (command == "STREAK_OFF") {
            // Disable streak mode
            sprite_manager.is_streak_mode = false;
            Serial.println("😐 Streak mode disabled - normal face");
            markActivity();
        } else if (command.startsWith("STATS:")) {
            // Parse legacy stats format for WPM only (CPU/RAM now handled by dynamic system)
            String stats = command.substring(6);
            
            int wpmStart = stats.indexOf("WPM:") + 4;
            if (wpmStart > 3) { // Only if WPM: was found
                int wpm = stats.substring(wpmStart).toInt();
                updateWPM(wpm);
            }
            
        } else if (command.startsWith("TIME:")) {
            // Handle time updates from Electron companion
            String time_str = command.substring(5);
            int hourCandidate = 0;
            int minuteCandidate = 0;
            if (parseTimeComponents(time_str, hourCandidate, minuteCandidate)) {
                char normalized[6];
                snprintf(normalized, sizeof(normalized), "%02d:%02d", hourCandidate, minuteCandidate);
                current_time_str = normalized;
                updateTimeDisplay();
            } else {
                Serial.print("❌ Invalid TIME payload: ");
                Serial.println(time_str);
            }
        
        } else if (command.startsWith("WPM:")) {
            // Handle WPM display updates
            wpm_speed = command.substring(4).toInt();
            updateWPM(wpm_speed);
            if (wpm_speed > 0) {
                markActivity();
            }
            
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
            
        } else if (command == "FIRMWARE?") {
            Serial.println("FIRMWARE:" + String(FIRMWARE_LEVEL));
            
        } else if (command.startsWith("SCREEN:")) {
            const bool bars = command != "SCREEN:CLASSIC";
            const bool light = command == "SCREEN:LIGHT";
            if (bars != barsScreenVisible() || light != barsScreenIsLight()) {
                barsScreenSetLight(light);
                setScreenStyle(bars);
            }
            markActivity();
            
        } else if (command.startsWith("ROOM:")) {
            // The user's own colours: ROOM:<wall>:<desk>, each six hex digits, or "-" for what the theme has
            const String rest = command.substring(5);
            const int colon = rest.indexOf(':');
            auto colour = [](String text, uint32_t& value) {
                text.trim();
                if (text == "-") { value = bars::NO_COLOR; return true; }
                if (text.length() != 6) return false;
                for (unsigned int i = 0; i < text.length(); i++) if (!isHexadecimalDigit(text[i])) return false;
                value = strtoul(text.c_str(), nullptr, 16);
                return true;
            };
            uint32_t wall = bars::NO_COLOR, desk = bars::NO_COLOR;
            if (colon > 0 && colour(rest.substring(0, colon), wall) && colour(rest.substring(colon + 1), desk)) {
                barsScreenSetRoom(wall, desk);
                force_render = true; // The cat's own picture has the room behind it painted in
                Serial.println("ROOM_OK");
            } else {
                Serial.println("❌ Invalid ROOM payload: " + rest);
            }

        } else if (command == "OUTFIT_BEGIN") {
            // The picture is about to change, so the cat must not wear it meanwhile
            if (sprite_manager.current_sprites[LAYER_ATTIRE] == customOutfitGet()) {
                sprite_manager.current_sprites[LAYER_ATTIRE] = NULL;
            }
            customOutfitBegin();
            
        } else if (command.startsWith("OUTFIT:")) {
            // Every row is confirmed, so that the app does not send faster than this loop reads
            const int row = command.substring(7).toInt();
            Serial.println((customOutfitRow(command.substring(7)) ? "OUTFIT_ROW:" : "OUTFIT_BAD_ROW:") + String(row));
            
        } else if (command.startsWith("OUTFIT_END:")) {
            Serial.println(customOutfitEnd(command.substring(11)) ? "OUTFIT_OK" : "OUTFIT_FAILED");
            markActivity();
            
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
            markActivity();
            }
            
        } else if (command == "PAW_IDLE") {
            // KEYPRESS-DRIVEN ANIMATION: Return to idle state
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time);
            // A resting cat falls asleep when its time comes. Without this it did so only when the app was silent
            // for 5 s, and the app sends readings every second: with the app running the cat never slept
            sprite_manager.idle_progression_enabled = true;
            Serial.println("🎬 Animation reset to idle");
            
        } else if (command == "KEYPRESS_EFFECTS_ON") {
            // KEYPRESS-DRIVEN ANIMATION: Enable effects for keypress system
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_FAST, current_time);
            sprite_manager.paw_animation_active = false; // Keep manual control
            Serial.println("✨ Keypress effects enabled (TYPING_FAST state)");
            markActivity();
            
        } else if (command == "KEYPRESS_EFFECTS_OFF") {
            // KEYPRESS-DRIVEN ANIMATION: Disable effects for keypress system.
            // The app says this a few seconds after the typing ended, when the cat already rests: putting it back
            // into a typing state then left it with one paw on the keys for good, and it never fell asleep
            if (sprite_manager.current_state > ANIM_STATE_IDLE_STAGE4) {
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_NORMAL, current_time);
                sprite_manager.paw_animation_active = false; // Keep manual control
            }
            Serial.println("✨ Keypress effects disabled (TYPING_NORMAL state)");
            markActivity();
            
        } else if (command == "KEYPRESS_HAPPY_ON") {
            // KEYPRESS-DRIVEN ANIMATION: Enable happy face + effects for keypress system
            sprite_manager.is_streak_mode = true;
            sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_FAST, current_time);
            sprite_manager.paw_animation_active = false; // Keep manual control
            Serial.println("😊 Keypress happy face + effects enabled");
            markActivity();
            
        } else if (command == "KEYPRESS_HAPPY_OFF") {
            // KEYPRESS-DRIVEN ANIMATION: Disable happy face + effects for keypress system
            sprite_manager.is_streak_mode = false;
            if (sprite_manager.current_state > ANIM_STATE_IDLE_STAGE4) { // A resting cat stays as it is, see above
                sprite_manager_set_state(&sprite_manager, ANIM_STATE_TYPING_NORMAL, current_time);
                sprite_manager.paw_animation_active = false; // Keep manual control
            }
            Serial.println("😊 Keypress happy face + effects disabled");
            markActivity();
            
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
            markActivity();

        } else if (command == "SKIN_LIST") {
            size_t count = 0;
            const char* const* names = skins_get_available_names(&count);
            Serial.print("🎨 Skins:");
            for (size_t i = 0; i < count; ++i) {
                Serial.print(' ');
                Serial.print(names[i]);
            }
            Serial.println();

        } else if (command.startsWith("SKIN:")) {
            String value = command.substring(5);
            value.trim();
            if (value.length() == 0 || value.equalsIgnoreCase("STOCK") || value.equalsIgnoreCase("OFF")) {
                v2_load_stock_skin();
                refreshSkinSprites();
                Serial.println("🐱 Skin set to stock");
            } else if (v2_load_skin(value.c_str())) {
                refreshSkinSprites();
                Serial.println("🐱 Skin set: " + value);
            } else {
                Serial.println("❌ Unknown skin: " + value);
            }
            markActivity();
        } else if (command.startsWith("TYPING:")) {
            // What stands beside the clock: TYPING:<name>:<number as shown>:<best speed of the day>
            const String rest = command.substring(7);
            const int first = rest.indexOf(':');
            const int second = rest.indexOf(':', first + 1);
            String label = first > 0 ? rest.substring(0, first) : String("");
            String value = second > first ? rest.substring(first + 1, second) : String("");
            String top = second > first ? rest.substring(second + 1) : String("");
            label.trim();
            value.trim();
            top.trim();
            if (label.length() > 0 && label.length() < sizeof(typing_label) && value.length() > 0 && value.length() < sizeof(typing_value)) {
                strlcpy(typing_label, label.c_str(), sizeof(typing_label));
                // The speed itself comes with every WPM: line, so here it is only named
                strlcpy(typing_value, label == "WPM" ? "" : value.c_str(), sizeof(typing_value));
                typing_top = top.length() > 0 && isDigit(top[0]) ? top.toInt() : -1;
                Serial.println("TYPING_OK");
            } else {
                Serial.println("❌ Invalid TYPING payload: " + rest);
            }
        } else if (command == "RENDERED?") {
            // What the last drawing showed: RENDERED:face=<stock|happy|blink|sleepy>,paws=<up|left|right|none>,effect=<none|left_spark|right_spark|sleepy>
            const char* face = rendered_face == v2_get_sprite(SPRITE_HAPPY_FACE) ? "happy" : rendered_face == v2_get_sprite(SPRITE_BLINK_FACE) ? "blink"
                             : rendered_face == v2_get_sprite(SPRITE_SLEEPY_FACE) ? "sleepy" : "stock";
            const char* paws = !rendered_paws ? "none" : rendered_paws == v2_get_sprite(SPRITE_LEFTPAWDOWN) ? "left"
                             : rendered_paws == v2_get_sprite(SPRITE_RIGHTPAWDOWN) ? "right" : "up";
            const char* effect = !rendered_effect ? "none" : rendered_effect == v2_get_sprite(SPRITE_LEFT_CLICK_EFFECT) ? "left_spark"
                               : rendered_effect == v2_get_sprite(SPRITE_RIGHT_CLICK_EFFECT) ? "right_spark" : "sleepy";
            Serial.println(String("RENDERED:face=") + face + ",paws=" + paws + ",effect=" + effect);
        } else if (command == "CHEER") {
            // The day's best typing speed was beaten
            cheer_started = millis();
            cheer_on = true;
            force_render = true;
            Serial.println("CHEER_OK");
            markActivity();
        } else if (command.startsWith("PET_COLOR:")) {
            // A colour version of the little dragon; PET_COLOR:OFF gives it its own green again
            String value = command.substring(10);
            value.trim();
            if (petSetColor(value.c_str())) {
                force_render = true;
                Serial.println(String("PET_COLOR_OK:") + petColorName());
            } else {
                Serial.println("❌ Unknown pet colour: " + value);
            }
            markActivity();
        } else if (command.startsWith("PET:")) {
            // A pet instead of the cat; PET:OFF brings the cat back with the fur and outfit it had
            String value = command.substring(4);
            value.trim();
            if (petSelect(value.c_str())) {
                force_render = true;
                Serial.println(String("PET_OK:") + petName());
            } else {
                Serial.println("❌ Unknown pet: " + value);
            }
            markActivity();
        } else if (command.startsWith("ELEMENT:")) {
            // Elements (attire) control
            String value = command.substring(8);
            value.trim();
            if (value.equalsIgnoreCase("OFF")) {
                sprite_manager.current_sprites[LAYER_ATTIRE] = NULL;
                Serial.println("🧢 Element OFF");
            } else {
                const lv_img_dsc_t* elt = value.equalsIgnoreCase("custom") ? customOutfitGet() : elements_get(value.c_str());
                if (elt != nullptr) {
                    sprite_manager.current_sprites[LAYER_ATTIRE] = elt;
                    Serial.println("🧢 Element set: " + value);
                } else {
                    Serial.println("❌ Unknown element: " + value);
                }
            }
            markActivity();
        } else if (command.startsWith("ELEMENT_INVERT:")) {
            String value = command.substring(15);
            value.trim();
            bool enable = value.equalsIgnoreCase("ON") || value.equalsIgnoreCase("TRUE") || value.equals("1");
            elements_set_invert(enable);
            Serial.println(String("🧢 Element invert ") + (enable ? "ON" : "OFF"));
            markActivity();
        } else if (command.startsWith("ELEMENT_PALETTE:")) {
            String value = command.substring(16);
            value.trim();
            value.toUpperCase();
            if (value == "ORIG" || value == "NONE") {
                elements_set_palette_mode(ELEMENT_PALETTE_NONE);
                Serial.println("🧢 Element palette mode: NONE");
            } else if (value == "RB" || value == "SWAPRB") {
                elements_set_palette_mode(ELEMENT_PALETTE_SWAP_RB);
                Serial.println("🧢 Element palette mode: SWAP_RB");
            } else if (value == "INV" || value == "INVERT") {
                elements_set_palette_mode(ELEMENT_PALETTE_INVERT);
                Serial.println("🧢 Element palette mode: INVERT");
            } else if (value == "RB_INV" || value == "SWAPRB_INVERT") {
                elements_set_palette_mode(ELEMENT_PALETTE_SWAP_RB_AND_INVERT);
                Serial.println("🧢 Element palette mode: SWAP_RB_AND_INVERT");
            } else if (value == "GB" || value == "SWAPGB") {
                elements_set_palette_mode(ELEMENT_PALETTE_SWAP_GB);
                Serial.println("🧢 Element palette mode: SWAP_GB");
            } else if (value == "RG" || value == "SWAPRG") {
                elements_set_palette_mode(ELEMENT_PALETTE_SWAP_RG);
                Serial.println("🧢 Element palette mode: SWAP_RG");
            } else if (value == "BRG") {
                elements_set_palette_mode(ELEMENT_PALETTE_ROTATE_BRG);
                Serial.println("🧢 Element palette mode: ROTATE_BRG");
            } else if (value == "GRB") {
                elements_set_palette_mode(ELEMENT_PALETTE_ROTATE_GRB);
                Serial.println("🧢 Element palette mode: ROTATE_GRB");
            } else {
                Serial.println("❌ Unknown ELEMENT_PALETTE mode. Use NONE|RB|INV|RB_INV|GB|RG|BRG|GRB");
            }
            markActivity();
        // NEW CONFIGURATION COMMANDS
        } else if (command.startsWith("DISPLAY_WPM:")) {
            String value = command.substring(12);
            settings.show_wpm = (value == "ON");
            updateDisplayVisibility();
            markActivity();
            
        } else if (command.startsWith("DISPLAY_TIME:")) {
            String value = command.substring(13);
            settings.show_time = (value == "ON");
            updateDisplayVisibility();
            markActivity();
            
        } else if (command.startsWith("TIME_FORMAT:")) {
            String format = command.substring(12);
            settings.time_format_24h = (format == "24");
            markActivity();
            
        } else if (command.startsWith("SLEEP_TIMEOUT:")) {
            int timeout = command.substring(14).toInt();
            if (timeout >= 1 && timeout <= 60) {
                settings.sleep_timeout_minutes = timeout;
                Serial.println("😴 Sleep timeout: " + String(timeout) + " minutes");
            } else {
                Serial.println("❌ Invalid sleep timeout (1-60 minutes)");
            }
            markActivity();
            
        } else if (command.startsWith("SENSITIVITY:")) {
            float sensitivity = command.substring(12).toFloat();
            if (sensitivity >= 0.1 && sensitivity <= 5.0) {
                settings.animation_sensitivity = sensitivity;
                Serial.println("🎚️ Animation sensitivity: " + String(sensitivity));
            } else {
                Serial.println("❌ Invalid sensitivity (0.1-5.0)");
            }
            markActivity();

        } else if (command == "BRIGHTNESS?") {
            int pct = (int)((settings.backlight_brightness * 100UL + (BACKLIGHT_BRIGHTNESS_MAX / 2)) / BACKLIGHT_BRIGHTNESS_MAX);
            Serial.println("💡 Brightness: " + String(pct) + "% (" + String(settings.backlight_brightness) + "/255)");
            markActivity();

        } else if (command.startsWith("BRIGHTNESS:")) {
            String value = command.substring(11);
            value.trim();
            bool isPercent = value.endsWith("%");
            if (isPercent) {
                value.remove(value.length() - 1);
            }
            
            int parsed = value.length() > 0 ? value.toInt() : settings.backlight_brightness;
            int brightness_value = settings.backlight_brightness;
            
            if (isPercent) {
                parsed = constrain(parsed, 0, 100);
                brightness_value = (int)((parsed * (long)BACKLIGHT_BRIGHTNESS_MAX + 50) / 100);
            } else {
                parsed = constrain(parsed, (int)BACKLIGHT_BRIGHTNESS_MIN, (int)BACKLIGHT_BRIGHTNESS_MAX);
                brightness_value = parsed;
            }
            
            settings.backlight_brightness = (uint8_t)brightness_value;
            refreshBacklightOutput();
            markActivity();
            
            int pct = (int)((settings.backlight_brightness * 100UL + (BACKLIGHT_BRIGHTNESS_MAX / 2)) / BACKLIGHT_BRIGHTNESS_MAX);
            Serial.println("💡 Brightness set: " + String(pct) + "% (" + String(settings.backlight_brightness) + "/255)");
            
        } else if (command == "BRIGHTNESS_DIM_TIMEOUT?") {
            if (settings.backlight_dim_timeout_minutes == 0) {
                Serial.println("💡 Auto-dim timeout: OFF");
            } else {
                Serial.println("💡 Auto-dim timeout: " + String(settings.backlight_dim_timeout_minutes) + " minute(s)");
            }
            markActivity();
            
        } else if (command.startsWith("BRIGHTNESS_DIM_TIMEOUT:")) {
            String value = command.substring(23);
            value.trim();
            uint16_t minutes = settings.backlight_dim_timeout_minutes;
            if (value.length() == 0) {
                minutes = BACKLIGHT_DIM_TIMEOUT_DEFAULT_MINUTES;
            } else if (value.equalsIgnoreCase("OFF") || value.equalsIgnoreCase("DISABLE") || value.equals("0")) {
                minutes = 0;
            } else {
                int parsed = value.toInt();
                if (parsed < (int)BACKLIGHT_DIM_TIMEOUT_MIN_MINUTES) parsed = BACKLIGHT_DIM_TIMEOUT_MIN_MINUTES;
                if (parsed > (int)BACKLIGHT_DIM_TIMEOUT_MAX_MINUTES) parsed = BACKLIGHT_DIM_TIMEOUT_MAX_MINUTES;
                minutes = (uint16_t)parsed;
            }
            
            settings.backlight_dim_timeout_minutes = minutes;
            markActivity();
            
            if (minutes == 0) {
                Serial.println("💡 Auto-dim disabled (always use saved brightness)");
            } else {
                Serial.println("💡 Auto-dim timeout set to " + String(minutes) + " minute(s)");
            }
            
        } else if (command == "SAVE_SETTINGS") {
            EEPROM.write(SCREEN_STYLE_ADDRESS, !barsScreenVisible() ? SCREEN_STYLE_CLASSIC : barsScreenIsLight() ? SCREEN_STYLE_LIGHT : 0);
            saveSettings();
            markActivity();
            
        } else if (command == "LOAD_SETTINGS") {
            loadSettings();
            updateDisplayVisibility();  // Apply the loaded settings immediately
            markActivity();
            
        } else if (command == "RESET_SETTINGS") {
            resetSettings();
            updateDisplayVisibility();  // Apply the reset settings immediately
            saveSettings();  // Save defaults to EEPROM
            Serial.println("🔄 Settings reset and saved");
            markActivity();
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
    manager->current_sprites[LAYER_ATTIRE] = NULL;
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
        
        // The sparks of fast typing are put up and taken down by the paw commands themselves (PAW_FRAME), with
        // the paws under the app's control. Clearing them here in the typing states too wiped every spark in the
        // same pass of the loop in which it was set, before it was ever drawn. So: while the cat is idle and
        // awake there are none; while it types they stay until the paw goes up, or a second at most should the
        // app fall silent with a paw down. (IDLE_STAGE4 has the sleepy "z" in this layer.)
        const bool typing = manager->current_state > ANIM_STATE_IDLE_STAGE4;
        if (!typing ? manager->current_state != ANIM_STATE_IDLE_STAGE4 : current_time - manager->paw_timer > 1000) {
            manager->current_sprites[LAYER_EFFECTS] = NULL;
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
        } else if (manager->is_streak_mode && manager->current_state > ANIM_STATE_IDLE_STAGE4) {
            // Happy for as long as the streak of typing lasts, also with the paws under the app's control:
            // asking for the cat's own paw animation here took the smile away at the first blink
            manager->current_sprites[LAYER_FACE] = v2_get_sprite(SPRITE_HAPPY_FACE);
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

// Tells the pet which of its parts go with what the cat would show now.
// The cat's sprites say it: the same animation drives both.
static void renderPet(const sprite_manager_t* manager) {
    const lv_img_dsc_t* face = manager->current_sprites[LAYER_FACE];
    const lv_img_dsc_t* paws = manager->current_sprites[LAYER_PAWS];
    const lv_img_dsc_t* effect = manager->current_sprites[LAYER_EFFECTS];
    int petFace = PET_PART_NONE, petPaws = PET_PART_NONE, petEffect = PET_PART_NONE;
    if (face) {
        petFace = face == v2_get_sprite(SPRITE_BLINK_FACE) ? PET_FACE_BLINK
                : face == v2_get_sprite(SPRITE_SLEEPY_FACE) ? PET_FACE_SLEEPY
                : face == v2_get_sprite(SPRITE_HAPPY_FACE) ? PET_FACE_HAPPY
                : PET_FACE_STOCK;
    }
    if (paws) {
        petPaws = paws == v2_get_sprite(SPRITE_LEFTPAWDOWN) ? PET_PAWS_LEFT_DOWN
                : paws == v2_get_sprite(SPRITE_RIGHTPAWDOWN) ? PET_PAWS_RIGHT_DOWN
                : PET_PAWS_UP;
    }
    if (effect) {
        petEffect = effect == v2_get_sprite(SPRITE_SLEEPY1) ? PET_EFFECT_SLEEPY1
                  : effect == v2_get_sprite(SPRITE_SLEEPY2) ? PET_EFFECT_SLEEPY2
                  : effect == v2_get_sprite(SPRITE_SLEEPY3) ? PET_EFFECT_SLEEPY3
                  : PET_PART_NONE; // The sparks are the cat's own, drawn under the pet: see sprite_render_layers
    }
    if (cheerActive()) {
        petFace = PET_FACE_HAPPY;
        petPaws = PET_PAWS_UP;
        petEffect = PET_PART_NONE;
    }
    // The pet's picture has finer dots than the cat's: the same height of hop is 4 px a cat's dot
    petLift(cheerLift() * 4);
    petRender(petFace, petPaws, petEffect);
}

void sprite_render_layers(sprite_manager_t* manager, lv_obj_t* canvas, uint32_t current_time) {
    // Clear canvas with minimal operations
    if (barsScreenVisible()) {
        barsPaintRoom((lv_color_t*)lv_canvas_get_img(canvas)->data, CAT_SIZE);
    } else {
        lv_canvas_fill_bg(canvas, lv_color_white(), LV_OPA_TRANSP);
    }
    
    // Render layers in order (back to front) with optimized drawing
    lv_draw_img_dsc_t img_dsc;
    lv_draw_img_dsc_init(&img_dsc);  // Initialize once outside loop
    
    // The paws go over the outfit: they are the nearest thing to the viewer, so a helmet,
    // a scarf or a pair of glasses must not cut into a paw that is up
    static const int DRAW_ORDER[NUM_LAYERS] = { LAYER_BODY, LAYER_FACE, LAYER_TABLE, LAYER_ATTIRE, LAYER_PAWS, LAYER_EFFECTS };
    // A pet has a picture of its own, laid over this one: here only the keyboard is left
    const bool pet = petActive();
    // Cheering for a record: happy, both paws up with sparks on alternating sides, hopping. The keyboard stays put
    const bool cheering = cheerActive();
    const int lift = cheerLift();
    for (int step = 0; step < NUM_LAYERS; step++) {
        const int layer = DRAW_ORDER[step];
        const lv_img_dsc_t* sprite = manager->current_sprites[layer];
        if (cheering) {
            if (layer == LAYER_FACE) sprite = v2_get_sprite(SPRITE_HAPPY_FACE);
            else if (layer == LAYER_PAWS) sprite = v2_get_sprite(SPRITE_TWOPAWSUP);
            else if (layer == LAYER_EFFECTS) sprite = v2_get_sprite(cheerStep() % 2 ? SPRITE_RIGHT_CLICK_EFFECT : SPRITE_LEFT_CLICK_EFFECT);
        }
        // Noted for RENDERED?, also for a pet: it is drawn from the same three, with its own pictures
        if (layer == LAYER_FACE) rendered_face = sprite;
        else if (layer == LAYER_PAWS) rendered_paws = sprite;
        else if (layer == LAYER_EFFECTS) rendered_effect = sprite;
        // Of the cat's picture a pet keeps the keyboard and the sparks of fast typing. The pets' own sparks were
        // the same ones at three quarters of the size and lay on the keys only: filmed on a real screen they could
        // not be seen on the light theme and hardly on the dark one, while the cat's show where they pass the keys
        if (pet && layer != LAYER_TABLE && !(layer == LAYER_EFFECTS && isSpark(sprite))) continue;
        if (sprite) {
            // Draw sprite at origin (0,0) - canvas will be zoomed to 4x size
            // Using single draw call per sprite to minimize operations
            const lv_img_dsc_t* toDraw = maybeSwapSpriteForLayer(layer, sprite);
            // The sparks are drawn in the colour of the texts, the one sure to show on the wall and the desk of the
            // theme: their own pink turns into the colour of the keys on the screens these cats have
            lv_draw_img_dsc_t dsc = img_dsc;
            if (isSpark(sprite) && sparkColor() != bars::NO_COLOR) {
                dsc.recolor = lv_color_hex(sparkColor());
                dsc.recolor_opa = LV_OPA_COVER;
            }
            lv_canvas_draw_img(canvas, 0, layer == LAYER_TABLE ? 0 : lift, toDraw, &dsc);
        }
    }
    if (pet) renderPet(manager);
}

// (test helper removed)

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
// Legacy upload handlers removed in V2 cleanup.

void setup() {
    // Initialize serial with larger buffer for upload protocol
    Serial.setRxBufferSize(4096);  // Larger RX buffer for big Base64 frames
    Serial.begin(921600);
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
    tft.setSwapBytes(false);  // Panel requires no byte swap
    tft.setRotation(0);
    
    initBacklightControl();
    applyBacklightBrightness(settings.backlight_brightness);
    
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
    
    // Permanent image byte-swap for core cat layers (body, face, paws, table, effects)
    g_layerSwap[LAYER_BODY] = true;
    g_layerSwap[LAYER_FACE] = true;
    g_layerSwap[LAYER_PAWS] = true;
    g_layerSwap[LAYER_TABLE] = true;
    g_layerSwap[LAYER_ATTIRE] = false;  // attire assets render correctly without byte swap
    g_layerSwap[LAYER_EFFECTS] = true;
    elements_set_invert(false);
    elements_set_palette_mode(ELEMENT_PALETTE_NONE);

    createBongoCat();
    
    // Apply loaded settings to display visibility now that UI is created
    barsScreenCreate(screen);
    const uint8_t style = EEPROM.read(SCREEN_STYLE_ADDRESS);
    barsScreenSetLight(style == SCREEN_STYLE_LIGHT);
    setScreenStyle(style != SCREEN_STYLE_CLASSIC);
    sprite_render_layers(&sprite_manager, cat_canvas, millis());
    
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

    // The picture for pets lies right over the cat's, under everything created later
    petCreate(screen);
    
    // Create WPM label (top left) with pixelated font  
    wpm_label = lv_label_create(screen);
    lv_label_set_text(wpm_label, "WPM: 0");
    lv_obj_set_style_text_font(wpm_label, &lv_font_unscii_16, 0);
    lv_obj_set_style_text_color(wpm_label, lv_color_black(), 0);
    lv_label_set_long_mode(wpm_label, LV_LABEL_LONG_CLIP);
    lv_obj_set_width(wpm_label, 110);
    lv_obj_align(wpm_label, LV_ALIGN_TOP_LEFT, 5, 5);
    
    // Create time label (top right) - bigger pixelated font
    time_label = lv_label_create(screen);
    lv_label_set_text(time_label, "00:00");
    lv_obj_set_style_text_font(time_label, &lv_font_unscii_16, 0);
    lv_obj_set_style_text_color(time_label, lv_color_black(), 0);
    lv_label_set_long_mode(time_label, LV_LABEL_LONG_CLIP);
    lv_obj_set_width(time_label, 90);
    lv_obj_set_style_text_align(time_label, LV_TEXT_ALIGN_RIGHT, 0);
    lv_obj_align(time_label, LV_ALIGN_TOP_RIGHT, -5, 5);
    updateTimeDisplay();
    
    // Initialize dynamic stats system with LHM-optimized configuration
    configureDynamicStats("cpu,cpu_temp,memory,gpu,gpu_temp");
    
    // Initial render
    sprite_render_layers(&sprite_manager, cat_canvas, millis());
}

void loop() {
    handleSerialCommands();
    
    uint32_t current_time = millis();

    // Upload protocols disabled; no timeout checks

    // Note: Upload timeout is already checked above
    
    // Update animations - removed fixed frame rate to prevent conflicts
    static uint32_t last_animation_update = 0;
    if (current_time - last_animation_update >= 25) {  // 40 FPS max (more responsive)
        sprite_manager_update(&sprite_manager, current_time);
        
        // Only render when a picture of some layer changed, to reduce canvas operations. Every layer is compared
        // with what was drawn last: the sum of the pictures' addresses, used before, stays the same for some pairs
        // of changes (a paw going up while a blink ends), and the cat then kept a paw on the keys with closed eyes
        // until its next blink
        static const lv_img_dsc_t* drawn_sprites[NUM_LAYERS] = {};
        static int drawn_cheer = -1;
        // While cheering the picture changes with every step, and once more when the cheering is over
        const int cheer = cheerActive() ? cheerStep() : -1;
        bool changed = cheer != drawn_cheer;
        for (int i = 0; i < NUM_LAYERS; i++) {
            if (sprite_manager.current_sprites[i] != drawn_sprites[i]) changed = true;
        }

        if (force_render || changed) {
            sprite_render_layers(&sprite_manager, cat_canvas, current_time);
            for (int i = 0; i < NUM_LAYERS; i++) drawn_sprites[i] = sprite_manager.current_sprites[i];
            drawn_cheer = cheer;
            force_render = false;
        }
        
        last_animation_update = current_time;
    }
    
    // Typing speed changes with every key, so the bars are refreshed more often than the clock
    static uint32_t last_bars_update = 0;
    if (current_time - last_bars_update >= 100) {
        refreshBars();
        last_bars_update = current_time;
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
    
    updateBacklightAutoDim(current_time);
    
    delay(2);  // Reduced from 5ms for better responsiveness
} 
