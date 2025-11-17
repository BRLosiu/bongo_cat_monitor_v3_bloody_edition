#include "v2_sprite_loader.h"
#include "animations_sprites.h"
#include "skins_registry.h"

#include <string.h>

// Static compiled sprites (from animations_sprites.h)
static const lv_img_dsc_t* s_compiled_sprites[15] = {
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

static const skin_definition_t* s_current_skin = nullptr; // nullptr == stock
static char s_current_skin_name[32] = "stock";

static const lv_img_dsc_t* getSkinSprite(skin_sprite_role_t role) {
    return skins_get_sprite(s_current_skin, role);
}

bool v2_sprite_loader_init() {
    // No-op in static mode; compiled sprites always available
    return true;
}

const lv_img_dsc_t* v2_get_sprite(int sprite_index) {
    switch (sprite_index) {
        case SPRITE_STANDARDBODY1:    return getSkinSprite(SKIN_SPRITE_BODY_MAIN);
        case SPRITE_BODYEARTWITCH:    return getSkinSprite(SKIN_SPRITE_BODY_EAR_TWITCH);
        case SPRITE_STOCK_FACE:       return getSkinSprite(SKIN_SPRITE_FACE_STOCK);
        case SPRITE_HAPPY_FACE:       return getSkinSprite(SKIN_SPRITE_FACE_HAPPY);
        case SPRITE_BLINK_FACE:       return getSkinSprite(SKIN_SPRITE_FACE_BLINK);
        case SPRITE_SLEEPY_FACE:      return getSkinSprite(SKIN_SPRITE_FACE_SLEEPY);
        case SPRITE_LEFTPAWDOWN:      return getSkinSprite(SKIN_SPRITE_PAW_LEFT);
        case SPRITE_RIGHTPAWDOWN:     return getSkinSprite(SKIN_SPRITE_PAW_RIGHT);
        case SPRITE_TWOPAWSUP:        return getSkinSprite(SKIN_SPRITE_PAW_BOTH);
        default: break;
    }

    if (sprite_index < 0 || sprite_index >= 15) {
        return s_compiled_sprites[0];
    }
    return s_compiled_sprites[sprite_index];
}

static void setCurrentSkin(const skin_definition_t* skin) {
    if (!skin || skin == skins_get_stock()) {
        s_current_skin = nullptr;
        strncpy(s_current_skin_name, "stock", sizeof(s_current_skin_name) - 1);
        s_current_skin_name[sizeof(s_current_skin_name) - 1] = '\0';
    } else {
        s_current_skin = skin;
        strncpy(s_current_skin_name, skin->name, sizeof(s_current_skin_name) - 1);
        s_current_skin_name[sizeof(s_current_skin_name) - 1] = '\0';
    }
}

bool v2_load_skin(const char* skin_name) {
    if (!skin_name || !*skin_name) {
        setCurrentSkin(nullptr);
        return true;
    }
    const skin_definition_t* skin = skins_get(skin_name);
    if (!skin) {
        return false;
    }
    setCurrentSkin(skin);
    return true;
}

bool v2_load_stock_skin() {
    setCurrentSkin(nullptr);
    return true;
}

bool v2_skin_exists(const char* skin_name) {
    return skins_get(skin_name) != nullptr;
}

void v2_free_current_skin() {
    setCurrentSkin(nullptr);
}

const char* v2_get_current_skin_name() {
    return s_current_skin_name;
}

size_t v2_get_memory_usage() { return 0; }
