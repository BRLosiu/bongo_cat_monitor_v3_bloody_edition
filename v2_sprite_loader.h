#ifndef V2_SPRITE_LOADER_H
#define V2_SPRITE_LOADER_H

#include "LittleFS.h"
#include <lvgl.h>
#include "skin_1_sprites.h"

// BCAT file header structure (matches our conversion tool)
typedef struct {
    char magic[4];        // "BCAT"
    uint16_t width;       // 64
    uint16_t height;      // 64
    uint16_t format;      // LV_IMG_CF_RGB565A8 (5)
    uint32_t data_size;   // 12288 (64*64*3 bytes)
    uint16_t reserved;    // 0 (padding)
} __attribute__((packed)) bcat_header_t;

// Sprite loading status
typedef enum {
    SPRITE_LOAD_SUCCESS = 0,
    SPRITE_LOAD_FILE_NOT_FOUND,
    SPRITE_LOAD_INVALID_FORMAT,
    SPRITE_LOAD_MEMORY_ERROR,
    SPRITE_LOAD_READ_ERROR
} sprite_load_result_t;

// V2 Dynamic Sprite Manager
typedef struct {
    // Dynamic sprite pointers (loaded from LittleFS)
    lv_img_dsc_t* dynamic_sprites[15];  // All 15 sprites for current skin
    
    // Current skin info
    String current_skin_name;
    bool using_dynamic_skin;
    
    // Memory management
    size_t total_memory_used;
    bool fallback_mode;  // Use compiled sprites if dynamic loading fails
    
    // Skin metadata
    uint32_t last_load_time;
    int sprites_loaded;
} v2_sprite_manager_t;

// Global sprite manager instance
extern v2_sprite_manager_t v2_sprite_mgr;

// Core functions
bool v2_sprite_loader_init();
sprite_load_result_t v2_load_sprite_from_file(const char* filepath, lv_img_dsc_t** sprite_out);
bool v2_load_skin(const char* skin_name);
void v2_free_current_skin();
bool v2_validate_sprite_file(const char* filepath);

// Skin management
bool v2_stock_skin_exists();
bool v2_load_stock_skin();
bool v2_skin_exists(const char* skin_name);
bool v2_load_embedded_skin_1();
void v2_list_available_skins();
const char* v2_get_current_skin_name();
size_t v2_get_memory_usage();

// Sprite access with fallback
const lv_img_dsc_t* v2_get_sprite(int sprite_index);

// Sprite indices (matches order in animations_sprites.h)
#define SPRITE_STANDARDBODY1 0
#define SPRITE_BODYEARTWITCH 1
#define SPRITE_STOCK_FACE 2
#define SPRITE_HAPPY_FACE 3
#define SPRITE_BLINK_FACE 4
#define SPRITE_SLEEPY_FACE 5
#define SPRITE_LEFTPAWDOWN 6
#define SPRITE_RIGHTPAWDOWN 7
#define SPRITE_TWOPAWSUP 8
#define SPRITE_LEFT_CLICK_EFFECT 9
#define SPRITE_RIGHT_CLICK_EFFECT 10
#define SPRITE_SLEEPY1 11
#define SPRITE_SLEEPY2 12
#define SPRITE_SLEEPY3 13
#define SPRITE_TABLE1 14

// Sprite file paths template
#define SKIN_PATH_TEMPLATE "/skins/%s/%s/%s.bin"

// Memory cleanup
void v2_free_sprite_memory(lv_img_dsc_t* sprite);

#endif // V2_SPRITE_LOADER_H
