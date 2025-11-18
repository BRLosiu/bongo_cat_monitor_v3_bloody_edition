#ifndef V2_SPRITE_LOADER_H
#define V2_SPRITE_LOADER_H

#include <lvgl.h>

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

// Initialize static sprite accessor (no filesystem/skins)
bool v2_sprite_loader_init();

// Get a sprite by index from compiled assets
const lv_img_dsc_t* v2_get_sprite(int sprite_index);

// Legacy skin API (stubs in static mode)
bool v2_load_skin(const char* skin_name);
bool v2_load_stock_skin();
bool v2_skin_exists(const char* skin_name);
void v2_free_current_skin();
const char* v2_get_current_skin_name();
size_t v2_get_memory_usage();

#endif // V2_SPRITE_LOADER_H
