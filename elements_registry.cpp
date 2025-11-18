#include "elements_registry.h"
#include <ctype.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    const char* name;
    const lv_img_dsc_t* img;
} element_entry_t;

static const element_entry_t kElements[] = {
    { "band", &band },
    { "basebal_hat", &basebal_hat },
    { "berserk", &berserk },
    { "gentelman", &gentelman },
    { "katana", &katana },
    { "kratos", &kratos },
    { "luffy", &luffy },
    { "mario_hat", &mario_hat },
    { "naruto_headband", &naruto_headband },
    { "wizard", &wizard },
    { "wizard2", &wizard2 },
};

static bool equalsIgnoreCase(const char* a, const char* b) {
    if (!a || !b) return false;
    while (*a && *b) {
        char ca = (char)tolower((unsigned char)*a);
        char cb = (char)tolower((unsigned char)*b);
        if (ca != cb) return false;
        ++a; ++b;
    }
    return *a == '\0' && *b == '\0';
}

// Simple cache of corrected descriptors to avoid repeated allocations
typedef struct {
    const lv_img_dsc_t* original;   // original flash-resident descriptor
    lv_img_dsc_t fixed;             // descriptor with data pointer redirected
    uint8_t* data_copy;             // heap buffer with corrected palette
    bool initialized;
    bool invert_applied;            // palette currently inverted
    element_palette_mode_t mode_applied; // last mode used to build palette
    bool has_override;
    element_palette_mode_t override_mode;
    bool swap_bytes_enabled;        // true-color byte swap override
} fixed_cache_entry_t;

static fixed_cache_entry_t s_fixed_cache[sizeof(kElements) / sizeof(kElements[0])];
static bool s_invert = false; // legacy toggle kept for compatibility
static element_palette_mode_t s_mode = ELEMENT_PALETTE_NONE;
static bool s_swap_bytes[sizeof(kElements) / sizeof(kElements[0])] = { false };

static void rebuildIndexedPalette(size_t idx) {
    fixed_cache_entry_t* slot = &s_fixed_cache[idx];
    const lv_img_dsc_t* src = slot->original;
    if (!src) return;
    if (src->header.cf != LV_IMG_CF_INDEXED_4BIT && src->header.cf != LV_IMG_CF_INDEXED_8BIT) return;
    if (!slot->data_copy) {
        slot->data_copy = (uint8_t*)malloc(src->data_size);
        if (!slot->data_copy) return;
    }
    memcpy(slot->data_copy, src->data, src->data_size);

    int paletteSize = (src->header.cf == LV_IMG_CF_INDEXED_8BIT) ? 256 : 16;
    element_palette_mode_t effective_mode = slot->has_override ? slot->override_mode : s_mode;
    bool doSwapRB = (effective_mode == ELEMENT_PALETTE_SWAP_RB || effective_mode == ELEMENT_PALETTE_SWAP_RB_AND_INVERT);
    bool doInvert = (s_invert || effective_mode == ELEMENT_PALETTE_INVERT || effective_mode == ELEMENT_PALETTE_SWAP_RB_AND_INVERT);

    for (int pidx = 0; pidx < paletteSize; ++pidx) {
        uint8_t* p = &slot->data_copy[pidx * 4];
        if (doSwapRB) {
            uint8_t tmp = p[0];
            p[0] = p[2];
            p[2] = tmp;
        }
        if (effective_mode == ELEMENT_PALETTE_SWAP_GB) {
            uint8_t tmp = p[1]; p[1] = p[2]; p[2] = tmp;
        } else if (effective_mode == ELEMENT_PALETTE_SWAP_RG) {
            uint8_t tmp = p[0]; p[0] = p[1]; p[1] = tmp;
        } else if (effective_mode == ELEMENT_PALETTE_ROTATE_BRG) {
            uint8_t r = p[0], g = p[1], b = p[2];
            p[0] = b; p[1] = r; p[2] = g;
        } else if (effective_mode == ELEMENT_PALETTE_ROTATE_GRB) {
            uint8_t r = p[0], g = p[1], b = p[2];
            p[0] = g; p[1] = r; p[2] = b;
        }
        if (doInvert) {
            p[0] = (uint8_t)(255 - p[0]);
            p[1] = (uint8_t)(255 - p[1]);
            p[2] = (uint8_t)(255 - p[2]);
        }
    }

    slot->fixed = *src;
    slot->fixed.data = slot->data_copy;
    slot->initialized = true;
    slot->invert_applied = s_invert;
    slot->mode_applied = effective_mode;
}

static const lv_img_dsc_t* fixIndexedPaletteIfNeeded(const lv_img_dsc_t* src) {
    if (!src) return nullptr;
    // Only handle indexed formats (palette present)
    if (src->header.cf != LV_IMG_CF_INDEXED_4BIT && src->header.cf != LV_IMG_CF_INDEXED_8BIT) {
        return src;
    }

    // Find cache slot by original pointer
    size_t idx = 0;
    for (; idx < (sizeof(kElements) / sizeof(kElements[0])); ++idx) {
        if (kElements[idx].img == src) break;
    }
    if (idx >= (sizeof(kElements) / sizeof(kElements[0]))) {
        // Not from registry; just return as-is
        return src;
    }

    fixed_cache_entry_t* slot = &s_fixed_cache[idx];
    element_palette_mode_t effective_mode = slot->has_override ? slot->override_mode : s_mode;
    if (slot->initialized && slot->invert_applied == s_invert && slot->mode_applied == effective_mode) return &slot->fixed;

    slot->original = src;
    rebuildIndexedPalette(idx);
    return slot->initialized ? &slot->fixed : src;
}

// Handle true-color (RGB565 / RGB565A8) byte swap if an override is set
static const lv_img_dsc_t* fixTrueColorIfNeeded(const lv_img_dsc_t* src, size_t elem_idx) {
    if (!src) return nullptr;
    if (!(src->header.cf == LV_IMG_CF_TRUE_COLOR ||
          src->header.cf == LV_IMG_CF_TRUE_COLOR_ALPHA ||
          src->header.cf == LV_IMG_CF_RGB565A8)) {
        return src; // Not a true-color format we need to touch
    }

    if (!s_swap_bytes[elem_idx]) return src; // No override

    fixed_cache_entry_t* slot = &s_fixed_cache[elem_idx];
    if (slot->initialized && slot->original == src && slot->swap_bytes_enabled) {
        return &slot->fixed;
    }

    if (!slot->data_copy || slot->fixed.data == nullptr || slot->original != src) {
        if (slot->data_copy) { free(slot->data_copy); slot->data_copy = nullptr; }
        slot->data_copy = (uint8_t*)malloc(src->data_size);
        if (!slot->data_copy) return src; // OOM fallback
    }
    memcpy(slot->data_copy, src->data, src->data_size);

    size_t total_px = (size_t)src->header.w * (size_t)src->header.h;
    if (src->header.cf == LV_IMG_CF_TRUE_COLOR_ALPHA) {
        // Interleaved per-pixel layout: [lo,hi,alpha]
        const size_t bpp = LV_IMG_PX_SIZE_ALPHA_BYTE; // expected 3
        for (size_t p = 0; p < total_px; ++p) {
            size_t base = p * bpp;
            uint8_t tmp = slot->data_copy[base];
            slot->data_copy[base] = slot->data_copy[base + 1];
            slot->data_copy[base + 1] = tmp;
        }
    } else {
        // Planar alpha (RGB565A8): color plane first
        size_t color_len = src->data_size;
        if (src->header.cf == LV_IMG_CF_RGB565A8) {
            size_t alpha_len = total_px;
            if (src->data_size > alpha_len) color_len = src->data_size - alpha_len; else color_len = 0;
        }
        for (size_t i = 0; i + 1 < color_len; i += 2) {
            uint8_t tmp = slot->data_copy[i];
            slot->data_copy[i] = slot->data_copy[i + 1];
            slot->data_copy[i + 1] = tmp;
        }
    }

    slot->original = src;
    slot->fixed = *src;
    slot->fixed.data = slot->data_copy;
    slot->initialized = true;
    slot->swap_bytes_enabled = true;
    slot->invert_applied = s_invert;
    slot->mode_applied = s_mode;
    return &slot->fixed;
}

const lv_img_dsc_t* elements_get(const char* name) {
    if (!name || !*name) return nullptr;
    for (size_t i = 0; i < sizeof(kElements) / sizeof(kElements[0]); ++i) {
        if (equalsIgnoreCase(name, kElements[i].name)) {
            const lv_img_dsc_t* src = kElements[i].img;
            if (src->header.cf == LV_IMG_CF_INDEXED_4BIT || src->header.cf == LV_IMG_CF_INDEXED_8BIT) {
                return fixIndexedPaletteIfNeeded(src);
            }
            // True-color path: apply byte-swap if requested
            return fixTrueColorIfNeeded(src, i);
        }
    }
    return nullptr;
}

void elements_set_invert(bool enabled) {
    s_invert = enabled;
    for (size_t i = 0; i < (sizeof(kElements) / sizeof(kElements[0])); ++i) {
        if (!s_fixed_cache[i].initialized) continue;
        rebuildIndexedPalette(i);
    }
}

bool elements_get_invert() { return s_invert; }

void elements_set_palette_mode(element_palette_mode_t mode) {
    s_mode = mode;
    for (size_t i = 0; i < (sizeof(kElements) / sizeof(kElements[0])); ++i) {
        if (!s_fixed_cache[i].initialized) continue;
        rebuildIndexedPalette(i);
    }
}

element_palette_mode_t elements_get_palette_mode() { return s_mode; }

static int find_element_index_by_name(const char* name) {
    if (!name) return -1;
    for (size_t i = 0; i < sizeof(kElements) / sizeof(kElements[0]); ++i) {
        if (equalsIgnoreCase(name, kElements[i].name)) return (int)i;
    }
    return -1;
}

void elements_set_palette_mode_for(const char* name, element_palette_mode_t mode) {
    int idx = find_element_index_by_name(name);
    if (idx < 0) return;
    fixed_cache_entry_t* slot = &s_fixed_cache[idx];
    slot->has_override = true;
    slot->override_mode = mode;
    slot->initialized = false;
}

void elements_clear_palette_mode_for(const char* name) {
    int idx = find_element_index_by_name(name);
    if (idx < 0) return;
    fixed_cache_entry_t* slot = &s_fixed_cache[idx];
    slot->has_override = false;
    slot->initialized = false;
}

void elements_set_swap_bytes_for(const char* name, bool enable) {
    int idx = -1;
    for (size_t i = 0; i < sizeof(kElements) / sizeof(kElements[0]); ++i) {
        if (equalsIgnoreCase(name, kElements[i].name)) { idx = (int)i; break; }
    }
    if (idx < 0) return;
    s_swap_bytes[idx] = enable;
    // Invalidate cache for this element
    s_fixed_cache[idx].initialized = false;
}


