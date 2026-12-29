#include "pets.h"
#include "pets_data.h"
#include "pets_colors.h"

#include <Arduino.h>
#include <string.h>
#include <strings.h>

// Where the pet's picture is on the screen (its top left corner, classic screen), chosen so that
// the pet's left paw rests where the cat's does and the keyboard stays as it is
static const int PET_SCREEN_X = 6;
static const int PET_SCREEN_Y = 69;
static const int PET_DOT = 3;            // screen pixels for one dot of a pet
static const int BARS_SHIFT = 12;        // the screen with bars has the cat this much lower
static const int SCREEN_W = 240;
static const int SCREEN_H = 320;

static lv_obj_t* s_canvas = nullptr;
static uint8_t* s_buffer = nullptr;      // PET_WIDTH x PET_HEIGHT, colour and alpha for every dot
static const pet_definition_t* s_pet = nullptr;
static bool s_bars = false;
static int s_lift = 0;                   // screen pixels the pet is moved from its place, for hopping
static const pet_color_t* s_color = nullptr;   // the chosen colour version, null for the pet's own colours

static void place() {
    if (!s_canvas) return;
    // The picture is enlarged around its middle, so the middle is what gets placed
    const int centerX = PET_SCREEN_X + PET_WIDTH * PET_DOT / 2;
    const int centerY = PET_SCREEN_Y + PET_HEIGHT * PET_DOT / 2 + (s_bars ? BARS_SHIFT : 0) + s_lift;
    lv_obj_align(s_canvas, LV_ALIGN_CENTER, centerX - SCREEN_W / 2, centerY - SCREEN_H / 2);
}

void petCreate(lv_obj_t* parent) {
    if (s_canvas) return;
    s_canvas = lv_canvas_create(parent);
    lv_img_set_antialias(s_canvas, false);
    lv_obj_add_flag(s_canvas, LV_OBJ_FLAG_HIDDEN);
}

// The picture needs memory only once somebody chooses a pet
static bool ensureBuffer() {
    if (s_buffer) return true;
    if (!s_canvas) return false;
    const size_t size = LV_CANVAS_BUF_SIZE_TRUE_COLOR_ALPHA(PET_WIDTH, PET_HEIGHT);
    s_buffer = (uint8_t*)malloc(size);
    if (!s_buffer) return false;
    memset(s_buffer, 0, size);
    lv_canvas_set_buffer(s_canvas, s_buffer, PET_WIDTH, PET_HEIGHT, LV_IMG_CF_TRUE_COLOR_ALPHA);
    lv_img_set_zoom(s_canvas, 256 * PET_DOT);
    lv_img_set_antialias(s_canvas, false);
    place();
    return true;
}

bool petSelect(const char* name) {
    if (!name || !*name || strcasecmp(name, "off") == 0 || strcasecmp(name, "cat") == 0) {
        s_pet = nullptr;
        if (s_canvas) lv_obj_add_flag(s_canvas, LV_OBJ_FLAG_HIDDEN);
        return true;
    }
    for (size_t i = 0; i < PET_COUNT; i++) {
        if (strcasecmp(name, PETS[i].name) != 0) continue;
        if (!ensureBuffer()) return false;
        s_pet = &PETS[i];
        lv_obj_clear_flag(s_canvas, LV_OBJ_FLAG_HIDDEN);
        return true;
    }
    return false;
}

bool petActive() { return s_pet != nullptr; }
const char* petName() { return s_pet ? s_pet->name : "off"; }

bool petSetColor(const char* name) {
    if (!name || !*name || strcasecmp(name, "off") == 0 || strcasecmp(name, "default") == 0) {
        s_color = nullptr;
        return true;
    }
    for (size_t i = 0; i < PET_COLOR_COUNT; i++) {
        if (strcasecmp(name, PET_COLORS[i].name) != 0) continue;
        s_color = &PET_COLORS[i];
        return true;
    }
    return false;
}

const char* petColorName() { return s_color ? s_color->name : "off"; }

// The colours to swap while the shown pet is drawn, or null: only the pet that has versions gets them
static const uint16_t* colorsToSwap() {
    return s_color && s_pet && strcasecmp(s_pet->name, PET_COLORS_FOR) == 0 ? s_color->to : nullptr;
}

void petPlace(bool bars) {
    s_bars = bars;
    place();
}

void petLift(int pixels) {
    if (pixels == s_lift) return;
    s_lift = pixels;
    place();
}

// Copies one part onto the picture; dots marked with PET_KEY are left as they are.
// With "swap", each of the pet's own colours becomes the colour in the same place of that list.
// With "flat" other than PET_OWN_COLORS (0xRRGGBB), every dot is drawn in that one colour.
static void draw(const pet_sprite_t& sprite, const uint16_t* swap = nullptr, uint32_t flat = PET_OWN_COLORS) {
    if (!sprite.px) return;
    const size_t step = LV_IMG_PX_SIZE_ALPHA_BYTE;
    for (int row = 0; row < sprite.h; row++) {
        const int y = sprite.y + row;
        if (y < 0 || y >= PET_HEIGHT) continue;
        const uint16_t* source = sprite.px + (size_t)row * sprite.w;
        for (int column = 0; column < sprite.w; column++) {
            uint16_t value = source[column];
            const int x = sprite.x + column;
            if (value == PET_KEY || x < 0 || x >= PET_WIDTH) continue;
            if (swap) {
                for (int part = 0; part < PET_COLOR_PARTS; part++) {
                    if (value == PET_COLOR_FROM[part]) { value = swap[part]; break; }
                }
            }
            const lv_color_t color = flat != PET_OWN_COLORS ? lv_color_hex(flat)
                                   : lv_color_make(((value >> 11) & 0x1F) << 3, ((value >> 5) & 0x3F) << 2, (value & 0x1F) << 3);
            uint8_t* dot = s_buffer + ((size_t)y * PET_WIDTH + x) * step;
            memcpy(dot, &color, step - 1);
            dot[step - 1] = 0xFF;
        }
    }
}

void petRender(int face, int paws, int effect, uint32_t effectColor) {
    if (!s_pet || !s_buffer || !s_canvas) return;
    memset(s_buffer, 0, LV_CANVAS_BUF_SIZE_TRUE_COLOR_ALPHA(PET_WIDTH, PET_HEIGHT));
    const uint16_t* swap = colorsToSwap();
    draw(s_pet->sprites[PET_BODY], swap);
    if (face >= PET_FACE_STOCK && face <= PET_FACE_SLEEPY) draw(s_pet->sprites[face], swap);
    if (paws >= PET_PAWS_UP && paws <= PET_PAWS_RIGHT_DOWN) draw(s_pet->sprites[paws], swap);
    // The sleeping "z" and the sparks keep their colours
    if (effect >= 0 && effect < PET_EFFECT_COUNT) draw(PET_EFFECTS[effect], nullptr, effectColor);
    lv_obj_invalidate(s_canvas);
}
