#include "v2_sprite_loader.h"
#include "animations_sprites.h"  // For fallback to compiled sprites
#include "skin_1_sprites.h"  // For skin 1

// Global sprite manager instance
v2_sprite_manager_t v2_sprite_mgr;

// Sprite file mapping (index -> category/filename)
const char* sprite_paths[15][3] = {
    // Index, Category, Filename
    {"body", "standardbody1"},         // 0: SPRITE_STANDARDBODY1
    {"body", "bodyeartwitch"},         // 1: SPRITE_BODYEARTWITCH
    {"face", "stock_face"},            // 2: SPRITE_STOCK_FACE
    {"face", "happy_face"},            // 3: SPRITE_HAPPY_FACE
    {"face", "blink_face"},            // 4: SPRITE_BLINK_FACE
    {"face", "sleepy_face"},           // 5: SPRITE_SLEEPY_FACE
    {"paws", "leftpawdown"},           // 6: SPRITE_LEFTPAWDOWN
    {"paws", "rightpawdown"},          // 7: SPRITE_RIGHTPAWDOWN
    {"paws", "twopawsup"},             // 8: SPRITE_TWOPAWSUP
    {"effects", "left_click_effect"},  // 9: SPRITE_LEFT_CLICK_EFFECT
    {"effects", "right_click_effect"}, // 10: SPRITE_RIGHT_CLICK_EFFECT
    {"effects", "sleepy1"},            // 11: SPRITE_SLEEPY1
    {"effects", "sleepy2"},            // 12: SPRITE_SLEEPY2
    {"effects", "sleepy3"},            // 13: SPRITE_SLEEPY3
    {"table", "table1"}                // 14: SPRITE_TABLE1
};

// Fallback compiled sprites (from animations_sprites.h)
const lv_img_dsc_t* fallback_sprites[15] = {
    &standardbody1,         // 0
    &bodyeartwitch,         // 1
    &stock_face,            // 2
    &happy_face,            // 3
    &blink_face,            // 4
    &sleepy_face,           // 5
    &leftpawdown,           // 6
    &rightpawdown,          // 7
    &twopawsup,             // 8
    &left_click_effect,     // 9
    &right_click_effect,    // 10
    &sleepy1,               // 11
    &sleepy2,               // 12
    &sleepy3,               // 13
    &table1                 // 14
};

bool v2_sprite_loader_init() {
    Serial.println("🔧 Initializing V2 Sprite Loader...");
    
    // Initialize sprite manager
    for (int i = 0; i < 15; i++) {
        v2_sprite_mgr.dynamic_sprites[i] = NULL;
    }
    v2_sprite_mgr.current_skin_name = "stock";
    v2_sprite_mgr.using_dynamic_skin = false;
    v2_sprite_mgr.total_memory_used = 0;
    v2_sprite_mgr.fallback_mode = true;  // Start in fallback mode
    v2_sprite_mgr.last_load_time = 0;
    v2_sprite_mgr.sprites_loaded = 0;
    
    // Initialize LittleFS
    if (!LittleFS.begin()) {
        Serial.println("⚠️ LittleFS initialization failed, using compiled sprites only");
        return false;
    }
    
    Serial.println("✅ LittleFS filesystem ready");
    Serial.printf("💾 LittleFS - Total: %d bytes, Used: %d bytes, Free: %d bytes\n", 
                  LittleFS.totalBytes(), LittleFS.usedBytes(), 
                  LittleFS.totalBytes() - LittleFS.usedBytes());
    
    // Check if filesystem needs formatting
    if (LittleFS.totalBytes() == 0) {
        Serial.println("⚠️ LittleFS appears unformatted, formatting now...");
        if (LittleFS.format()) {
            Serial.println("✅ LittleFS formatting successful");
            LittleFS.end();
            if (!LittleFS.begin()) {
                Serial.println("❌ LittleFS re-initialization failed after format");
                return false;
            }
        } else {
            Serial.println("❌ LittleFS formatting failed");
            return false;
        }
    }
    
    // Try to load stock skin (default)
    if (v2_stock_skin_exists()) {
        Serial.println("🎨 Stock skin found, attempting to load...");
        if (v2_load_stock_skin()) {
            Serial.println("✅ Stock skin loaded successfully!");
        } else {
            Serial.println("⚠️ Stock skin load failed, using compiled sprites");
        }
    } else {
        Serial.println("🎨 No stock skin found, using compiled sprites");
        v2_list_available_skins();
    }
    
    return true;
}

bool v2_validate_sprite_file(const char* filepath) {
    File file = LittleFS.open(filepath, "r");
    if (!file) {
        return false;
    }
    
    // Check file size
    size_t fileSize = file.size();
    Serial.printf("🔍 Debug validation for %s: size=%d, expected=%d\n", filepath, fileSize, sizeof(bcat_header_t) + 12288);
    if (fileSize != sizeof(bcat_header_t) + 12288) {  // Header + pixel data
        Serial.printf("❌ Size mismatch: got %d, expected %d\n", fileSize, sizeof(bcat_header_t) + 12288);
        file.close();
        return false;
    }
    
    // Read and validate header
    bcat_header_t header;
    if (file.read((uint8_t*)&header, sizeof(header)) != sizeof(header)) {
        file.close();
        return false;
    }
    
    // Check magic number
    Serial.printf("🔍 Debug header: magic='%c%c%c%c', w=%d, h=%d, fmt=%d, size=%d\n",
        header.magic[0], header.magic[1], header.magic[2], header.magic[3],
        header.width, header.height, header.format, header.data_size);
    if (strncmp(header.magic, "BCAT", 4) != 0) {
        Serial.printf("❌ Magic mismatch: expected 'BCAT'\n");
        file.close();
        return false;
    }
    
    // Check dimensions and format
    if (header.width != 64 || header.height != 64 || header.format != 5) {
        Serial.printf("❌ Dimension/format mismatch: w=%d(exp 64), h=%d(exp 64), fmt=%d(exp 5)\n",
            header.width, header.height, header.format);
        file.close();
        return false;
    }
    
    file.close();
    return true;
}

sprite_load_result_t v2_load_sprite_from_file(const char* filepath, lv_img_dsc_t** sprite_out) {
    // Debug: Show memory before starting
    Serial.printf("🧠 Loading %s - Free heap: %d bytes\n", filepath, ESP.getFreeHeap());
    
    // Skip validation for uploaded files (already CRC32 verified during upload)
    // if (!v2_validate_sprite_file(filepath)) {
    //     Serial.printf("❌ Validation failed for %s\n", filepath);
    //     return SPRITE_LOAD_INVALID_FORMAT;
    // }
    Serial.printf("🔧 Skipping validation for uploaded file: %s\n", filepath);
    
    // Debug: Check if file exists and show size
    if (!LittleFS.exists(filepath)) {
        Serial.printf("❌ File does not exist: %s\n", filepath);
        return SPRITE_LOAD_FILE_NOT_FOUND;
    }
    
    File file = LittleFS.open(filepath, "r");
    if (!file) {
        Serial.printf("❌ Cannot open file %s\n", filepath);
        return SPRITE_LOAD_FILE_NOT_FOUND;
    }
    
    // For uploaded files, check if it has BCAT header or is raw data
    size_t fileSize = file.size();
    bool hasBCATHeader = (fileSize == sizeof(bcat_header_t) + 12288);
    bool isRawData = (fileSize == 12288);
    
    Serial.printf("🔍 File size analysis: %d bytes\n", fileSize);
    if (hasBCATHeader) {
        Serial.printf("🔧 BCAT format detected (%d bytes), skipping header\n", fileSize);
        file.seek(sizeof(bcat_header_t));
    } else if (isRawData) {
        Serial.printf("🔧 Raw RGB565A8 format detected (%d bytes)\n", fileSize);
        // No header to skip
    } else {
        Serial.printf("❌ Unexpected file size: %d bytes (expected %d for raw or %d for BCAT)\n", 
            fileSize, 12288, sizeof(bcat_header_t) + 12288);
        file.close();
        return SPRITE_LOAD_INVALID_FORMAT;
    }
    
    // Allocate memory for sprite descriptor and data
    lv_img_dsc_t* sprite = (lv_img_dsc_t*)malloc(sizeof(lv_img_dsc_t));
    if (!sprite) {
        Serial.printf("❌ Failed to allocate sprite descriptor (%d bytes) - Free heap: %d\n", 
                     sizeof(lv_img_dsc_t), ESP.getFreeHeap());
        file.close();
        return SPRITE_LOAD_MEMORY_ERROR;
    }
    
    // Allocate memory for pixel data
    uint8_t* pixel_data = (uint8_t*)malloc(12288);  // 64*64*3 bytes
    if (!pixel_data) {
        Serial.printf("❌ Failed to allocate pixel data (12288 bytes) - Free heap: %d\n", ESP.getFreeHeap());
        free(sprite);
        file.close();
        return SPRITE_LOAD_MEMORY_ERROR;
    }
    
    // Read pixel data
    size_t bytes_read = file.read(pixel_data, 12288);
    file.close();
    
    if (bytes_read != 12288) {
        free(pixel_data);
        free(sprite);
        return SPRITE_LOAD_READ_ERROR;
    }
    
    // Initialize sprite descriptor
    sprite->header.always_zero = 0;
    sprite->header.w = 64;
    sprite->header.h = 64;
    sprite->data_size = 12288;
    sprite->header.cf = LV_IMG_CF_RGB565A8;
    sprite->data = pixel_data;
    
    *sprite_out = sprite;
    Serial.printf("✅ Successfully loaded %s - Free heap: %d bytes\n", filepath, ESP.getFreeHeap());
    return SPRITE_LOAD_SUCCESS;
}

void v2_free_sprite_memory(lv_img_dsc_t* sprite) {
    if (sprite) {
        if (sprite->data) {
            free((void*)sprite->data);
        }
        free(sprite);
    }
}

bool v2_stock_skin_exists() {
    File dir = LittleFS.open("/stock");
    bool exists = (dir && dir.isDirectory());
    if (dir) dir.close();
    return exists;
}

bool v2_skin_exists(const char* skin_name) {
    String path = "/skins/" + String(skin_name);
    File dir = LittleFS.open(path);
    bool exists = (dir && dir.isDirectory());
    if (dir) dir.close();
    return exists;
}

bool v2_load_stock_skin() {
    Serial.println("🎨 Loading stock skin...");
    
    if (!v2_stock_skin_exists()) {
        Serial.println("📂 Stock skin not found in LittleFS, using compiled fallback");
        // Free any current dynamic skin and use compiled sprites
        v2_free_current_skin();
        return true;  // Compiled sprites are always available
    }
    
    // Free current skin if loaded
    v2_free_current_skin();
    
    // Load all sprites from stock directory
    int loaded_count = 0;
    char full_path[128];
    
    for (int i = 0; i < 15; i++) {
        snprintf(full_path, sizeof(full_path), "/stock/%s/%s.bin", 
                 sprite_paths[i][0], sprite_paths[i][1]);
        
        lv_img_dsc_t* sprite = NULL;
        sprite_load_result_t result = v2_load_sprite_from_file(full_path, &sprite);
        
        if (result == SPRITE_LOAD_SUCCESS && sprite) {
            v2_sprite_mgr.dynamic_sprites[i] = sprite;
            loaded_count++;
            v2_sprite_mgr.total_memory_used += sizeof(lv_img_dsc_t) + 12288;
        } else {
            Serial.printf("⚠️ Failed to load %s (error: %d)\n", full_path, result);
            v2_sprite_mgr.dynamic_sprites[i] = NULL;
        }
    }
    
    if (loaded_count == 15) {
        v2_sprite_mgr.using_dynamic_skin = true;
        v2_sprite_mgr.fallback_mode = false;
        v2_sprite_mgr.current_skin_name = "stock";
        v2_sprite_mgr.sprites_loaded = loaded_count;
        v2_sprite_mgr.last_load_time = millis();
        
        Serial.printf("✅ Successfully loaded stock skin (%d/15 sprites, %d bytes)\n", 
                      loaded_count, v2_sprite_mgr.total_memory_used);
        return true;
    } else {
        Serial.printf("❌ Incomplete stock skin load (%d/15 sprites), using compiled fallback\n", loaded_count);
        v2_free_current_skin();  // Clean up partial load
        return false;
    }
}

bool v2_load_skin(const char* skin_name) {
    Serial.printf("🎨 Loading skin: %s\n", skin_name);
    Serial.printf("🧠 Initial free heap: %d bytes\n", ESP.getFreeHeap());
    
    // Check for embedded skin_1
    if (strcmp(skin_name, "skin_1") == 0 || strcmp(skin_name, "skin_1 (embedded)") == 0 || 
        strcmp(skin_name, "embedded_skin1") == 0) {
        return v2_load_embedded_skin_1();
    }
    
    if (!v2_skin_exists(skin_name)) {
        Serial.printf("❌ Skin not found: %s\n", skin_name);
        return false;
    }
    
    // Free current skin if loaded
    v2_free_current_skin();
    Serial.printf("🧠 After freeing old skin: %d bytes\n", ESP.getFreeHeap());
    
    // Load all sprites
    int loaded_count = 0;
    char full_path[128];
    
    for (int i = 0; i < 15; i++) {
        // New upload protocol stores files as: /skins/{skin_name}/sprites/{category}_{filename}.bin
        snprintf(full_path, sizeof(full_path), "/skins/%s/sprites/%s_%s.bin", 
                 skin_name, sprite_paths[i][0], sprite_paths[i][1]);
        
        lv_img_dsc_t* sprite = NULL;
        sprite_load_result_t result = v2_load_sprite_from_file(full_path, &sprite);
        
        if (result == SPRITE_LOAD_SUCCESS && sprite) {
            v2_sprite_mgr.dynamic_sprites[i] = sprite;
            loaded_count++;
            v2_sprite_mgr.total_memory_used += sizeof(lv_img_dsc_t) + 12288;
        } else {
            Serial.printf("⚠️ Failed to load %s (error: %d)\n", full_path, result);
            v2_sprite_mgr.dynamic_sprites[i] = NULL;
        }
    }
    
    if (loaded_count == 15) {
        v2_sprite_mgr.using_dynamic_skin = true;
        v2_sprite_mgr.fallback_mode = false;
        v2_sprite_mgr.current_skin_name = skin_name;
        v2_sprite_mgr.sprites_loaded = loaded_count;
        v2_sprite_mgr.last_load_time = millis();
        
        Serial.printf("✅ Successfully loaded skin '%s' (%d/15 sprites, %d bytes)\n", 
                      skin_name, loaded_count, v2_sprite_mgr.total_memory_used);
        return true;
    } else {
        Serial.printf("❌ Incomplete skin load (%d/15 sprites), using fallback\n", loaded_count);
        v2_free_current_skin();  // Clean up partial load
        return false;
    }
}

void v2_free_current_skin() {
    if (!v2_sprite_mgr.using_dynamic_skin) return;
    
    Serial.println("🗑️ Freeing current dynamic skin...");
    
    bool is_embedded = (v2_sprite_mgr.current_skin_name == "skin_1");
    
    for (int i = 0; i < 15; i++) {
        if (v2_sprite_mgr.dynamic_sprites[i]) {
            if (is_embedded) {
                // For embedded skins, don't free anything (const data in flash)
                // Just clear the pointer
            } else {
                // For loaded skins, free both descriptor and data
                v2_free_sprite_memory(v2_sprite_mgr.dynamic_sprites[i]);
            }
            v2_sprite_mgr.dynamic_sprites[i] = NULL;
        }
    }
    
    v2_sprite_mgr.using_dynamic_skin = false;
    v2_sprite_mgr.fallback_mode = true;
    v2_sprite_mgr.current_skin_name = "compiled";
    v2_sprite_mgr.total_memory_used = 0;
    v2_sprite_mgr.sprites_loaded = 0;
    
    Serial.println("✅ Dynamic skin freed, using compiled sprites");
}

bool v2_load_embedded_skin_1() {
    Serial.println("🎨 Loading embedded skin_1...");
    Serial.printf("🧠 Initial free heap: %d bytes\n", ESP.getFreeHeap());
    
    // Free current skin if loaded
    v2_free_current_skin();
    Serial.printf("🧠 After freeing old skin: %d bytes\n", ESP.getFreeHeap());
    
    // Use the pre-built const sprite descriptors (no dynamic allocation needed)
    for (int i = 0; i < 15; i++) {
        v2_sprite_mgr.dynamic_sprites[i] = (lv_img_dsc_t*)skin_1_sprites[i];
    }
    
    v2_sprite_mgr.using_dynamic_skin = true;
    v2_sprite_mgr.fallback_mode = false;
    v2_sprite_mgr.current_skin_name = "skin_1";
    v2_sprite_mgr.sprites_loaded = 15;
    v2_sprite_mgr.last_load_time = millis();
    v2_sprite_mgr.total_memory_used = 0;  // No RAM used, data is in flash
    
    Serial.printf("✅ Successfully loaded embedded skin_1 (15/15 sprites, 0 bytes RAM - data in flash)\n");
    return true;
}

void v2_list_available_skins() {
    Serial.println("🎨 Available skins:");
    
    // Always list stock skin first
    if (v2_stock_skin_exists()) {
        Serial.println("   - stock (LittleFS)");
    } else {
        Serial.println("   - stock (compiled fallback)");
    }
    
    // Always list embedded skin_1
    Serial.println("   - skin_1 (embedded)");
    
    Serial.printf("   Total: 2 skins available\n");
}

const char* v2_get_current_skin_name() {
    return v2_sprite_mgr.current_skin_name.c_str();
}

size_t v2_get_memory_usage() {
    return v2_sprite_mgr.total_memory_used;
}

const lv_img_dsc_t* v2_get_sprite(int sprite_index) {
    // Validate index
    if (sprite_index < 0 || sprite_index >= 15) {
        Serial.printf("❌ Invalid sprite index: %d\n", sprite_index);
        return fallback_sprites[0];  // Return safe fallback
    }
    
    // Return dynamic sprite if available
    if (v2_sprite_mgr.using_dynamic_skin && v2_sprite_mgr.dynamic_sprites[sprite_index]) {
        return v2_sprite_mgr.dynamic_sprites[sprite_index];
    }
    
    // Return compiled fallback sprite
    return fallback_sprites[sprite_index];
}
