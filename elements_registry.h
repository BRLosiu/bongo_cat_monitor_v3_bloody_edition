#ifndef ELEMENTS_REGISTRY_H
#define ELEMENTS_REGISTRY_H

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

#include "elements_sprites.h"

typedef enum {
    ELEMENT_PALETTE_NONE = 0,
    ELEMENT_PALETTE_SWAP_RB,
    ELEMENT_PALETTE_INVERT,
    ELEMENT_PALETTE_SWAP_RB_AND_INVERT,
    ELEMENT_PALETTE_SWAP_GB,
    ELEMENT_PALETTE_SWAP_RG,
    ELEMENT_PALETTE_ROTATE_BRG,   // (R,G,B)->(B,R,G)
    ELEMENT_PALETTE_ROTATE_GRB    // (R,G,B)->(G,R,B)
} element_palette_mode_t;

// Returns a pointer to an attire element by canonical name (e.g., "band").
// Returns nullptr if not found.
const lv_img_dsc_t* elements_get(const char* name);

// Enable/disable color inversion for indexed elements (palette invert only).
void elements_set_invert(bool enabled);
bool elements_get_invert();

// Set/get palette transform mode
void elements_set_palette_mode(element_palette_mode_t mode);
element_palette_mode_t elements_get_palette_mode();

// Per-element override API
// Set a specific palette mode for a given element name (overrides global mode)
void elements_set_palette_mode_for(const char* name, element_palette_mode_t mode);
// Clear override for a given element; it will use the global mode again
void elements_clear_palette_mode_for(const char* name);

// Per-element byte-swap override (for true-color images exported with wrong endianness)
void elements_set_swap_bytes_for(const char* name, bool enable);

#endif // ELEMENTS_REGISTRY_H


