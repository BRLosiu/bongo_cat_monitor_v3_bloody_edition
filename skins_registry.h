#ifndef SKINS_REGISTRY_H
#define SKINS_REGISTRY_H

// Include LVGL for image descriptor types
#ifdef __has_include
    #if __has_include("lvgl.h")
        #ifndef LV_LVGL_H_INCLUDE_SIMPLE
            #define LV_LVGL_H_INCLUDE_SIMPLE
        #endif
    #endif
#endif

#if defined(LV_LVGL_H_INCLUDE_SIMPLE)
    #include "lvgl.h"
#else
    #include "lvgl/lvgl.h"
#endif

#include <stddef.h>

typedef enum {
    SKIN_SPRITE_BODY_MAIN = 0,
    SKIN_SPRITE_BODY_EAR_TWITCH,
    SKIN_SPRITE_FACE_STOCK,
    SKIN_SPRITE_FACE_HAPPY,
    SKIN_SPRITE_FACE_BLINK,
    SKIN_SPRITE_FACE_SLEEPY,
    SKIN_SPRITE_PAW_LEFT,
    SKIN_SPRITE_PAW_RIGHT,
    SKIN_SPRITE_PAW_BOTH,
    SKIN_SPRITE_COUNT
} skin_sprite_role_t;

typedef struct {
    const char* name;
    const lv_img_dsc_t* sprites[SKIN_SPRITE_COUNT];
} skin_definition_t;

// Lookup a skin definition by canonical name (case-insensitive).
// Returns nullptr if the skin is not known.
const skin_definition_t* skins_get(const char* name);

// Returns the built-in stock skin definition.
const skin_definition_t* skins_get_stock();

// Retrieve a sprite for the given role, falling back to stock when needed.
const lv_img_dsc_t* skins_get_sprite(const skin_definition_t* skin, skin_sprite_role_t role);

// Optional helper to list available skin names.
const char* const* skins_get_available_names(size_t* count);

// Determine whether a sprite descriptor needs byte swapping for correct colors.
bool skins_sprite_requires_byte_swap(const lv_img_dsc_t* sprite);

#endif // SKINS_REGISTRY_H


