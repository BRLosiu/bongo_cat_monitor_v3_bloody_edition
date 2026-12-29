#include "skins_registry.h"
#include "skins_sprites.h"
#include "animations_sprites.h"

#include <ctype.h>
#include <string.h>

static bool equalsIgnoreCase(const char* a, const char* b) {
    if (!a || !b) return false;
    while (*a && *b) {
        char ca = (char)tolower((unsigned char)*a);
        char cb = (char)tolower((unsigned char)*b);
        if (ca != cb) return false;
        ++a;
        ++b;
    }
    return *a == '\0' && *b == '\0';
}

static const skin_definition_t kSkins[] = {
    {
        "stock",
        {
            &standardbody1,
            &bodyeartwitch,
            &stock_face,
            &happy_face,
            &blink_face,
            &sleepy_face,
            &leftpawdown,
            &rightpawdown,
            &twopawsup
        }
    },
    {
        "siamese",
        {
            &siamese_standardbody1,
            &siamese_bodyeartwitch,
            &siamese_stock_face,
            &siamese_happy_face,
            nullptr,
            nullptr,
            &siamese_leftpawdown,
            &siamese_rightpawdown,
            &siamese_twopawsup
        }
    },
    {
        "cyber",
        {
            &cyber_standardbody1,
            &cyber_bodyeartwitch,
            &cyber_stock_face,
            &cyber_happy_face,
            &cyber_blink_face,
            &cyber_sleepy_face,
            &cyber_leftpawdown,
            &cyber_rightpawdown,
            &cyber_twopawsup
        }
    },
    {
        "demon",
        {
            &demon_standardbody1,
            &demon_bodyeartwitch,
            &demon_stock_face,
            &demon_happy_face,
            &demon_blink_face,
            &demon_sleepy_face,
            &demon_leftpawdown,
            &demon_rightpawdown,
            &demon_twopawsup
        }
    },
    {
        "orange",
        {
            &orange_standardbody1,
            &orange_bodyeartwitch,
            nullptr,
            nullptr,
            nullptr,
            nullptr,
            &orange_leftpawdown,
            &orange_rightpawdown,
            &orange_twopawsup
        }
    },
    {
        "dragon",
        {
            &dragon_standardbody1,
            &dragon_bodyeartwitch,
            &dragon_stock_face,
            &dragon_happy_face,
            &dragon_blink_face,
            &dragon_sleepy_face,
            &dragon_leftpawdown,
            &dragon_rightpawdown,
            &dragon_twopawsup
        }
    }
};

const skin_definition_t* skins_get(const char* name) {
    if (!name || !*name) return nullptr;
    for (size_t i = 0; i < sizeof(kSkins) / sizeof(kSkins[0]); ++i) {
        if (equalsIgnoreCase(name, kSkins[i].name)) {
            return &kSkins[i];
        }
    }
    return nullptr;
}

const skin_definition_t* skins_get_stock() {
    return &kSkins[0];
}

const lv_img_dsc_t* skins_get_sprite(const skin_definition_t* skin, skin_sprite_role_t role) {
    if (role < 0 || role >= SKIN_SPRITE_COUNT) {
        return nullptr;
    }
    const skin_definition_t* chosen = skin ? skin : skins_get_stock();
    const lv_img_dsc_t* sprite = chosen->sprites[role];
    if (sprite) {
        return sprite;
    }
    return skins_get_stock()->sprites[role];
}

const char* const* skins_get_available_names(size_t* count) {
    static const char* names[sizeof(kSkins) / sizeof(kSkins[0])] = { nullptr };
    static bool initialized = false;
    if (!initialized) {
        for (size_t i = 0; i < sizeof(kSkins) / sizeof(kSkins[0]); ++i) {
            names[i] = kSkins[i].name;
        }
        initialized = true;
    }
    if (count) {
        *count = sizeof(kSkins) / sizeof(kSkins[0]);
    }
    return names;
}

typedef struct {
    const lv_img_dsc_t* img;
    bool needs_swap;
} sprite_swap_entry_t;

static const sprite_swap_entry_t kSpriteSwapTable[] = {
    // Stock sprites (require swap)
    { &standardbody1, true },
    { &bodyeartwitch, true },
    { &stock_face, true },
    { &happy_face, true },
    { &blink_face, true },
    { &sleepy_face, true },
    { &leftpawdown, true },
    { &rightpawdown, true },
    { &twopawsup, true },
    { &table1, true },
    { &left_click_effect, true },
    { &right_click_effect, true },
    { &sleepy1, true },
    { &sleepy2, true },
    { &sleepy3, true },

    // Siamese skin (exports already little-endian; skip swap)
    { &siamese_standardbody1, false },
    { &siamese_bodyeartwitch, false },
    { &siamese_stock_face, false },
    { &siamese_happy_face, false },
    { &siamese_leftpawdown, false },
    { &siamese_rightpawdown, false },
    { &siamese_twopawsup, false },

    // Cyber skin (already little-endian, no swap)
    { &cyber_standardbody1, false },
    { &cyber_bodyeartwitch, false },
    { &cyber_stock_face, false },
    { &cyber_happy_face, false },
    { &cyber_blink_face, false },
    { &cyber_sleepy_face, false },
    { &cyber_leftpawdown, false },
    { &cyber_rightpawdown, false },
    { &cyber_twopawsup, false },

    // Demon skin (already little-endian, no swap)
    { &demon_standardbody1, false },
    { &demon_bodyeartwitch, false },
    { &demon_stock_face, false },
    { &demon_happy_face, false },
    { &demon_blink_face, false },
    { &demon_sleepy_face, false },
    { &demon_leftpawdown, false },
    { &demon_rightpawdown, false },
    { &demon_twopawsup, false },

    // Orange skin (already little-endian, no swap)
    { &orange_standardbody1, false },
    { &orange_bodyeartwitch, false },
    { &orange_leftpawdown, false },
    { &orange_rightpawdown, false },
    { &orange_twopawsup, false },

    // Dragon skin (already little-endian, no swap)
    { &dragon_standardbody1, false },
    { &dragon_bodyeartwitch, false },
    { &dragon_stock_face, false },
    { &dragon_happy_face, false },
    { &dragon_blink_face, false },
    { &dragon_sleepy_face, false },
    { &dragon_leftpawdown, false },
    { &dragon_rightpawdown, false },
    { &dragon_twopawsup, false }
};

bool skins_sprite_requires_byte_swap(const lv_img_dsc_t* sprite) {
    if (!sprite) return false;
    for (size_t i = 0; i < sizeof(kSpriteSwapTable) / sizeof(kSpriteSwapTable[0]); ++i) {
        if (kSpriteSwapTable[i].img == sprite) {
            return kSpriteSwapTable[i].needs_swap;
        }
    }
    // Default to requiring swap to maintain previous behavior for unknown assets.
    return true;
}


