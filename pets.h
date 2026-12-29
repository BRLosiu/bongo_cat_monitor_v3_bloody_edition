#ifndef PETS_H
#define PETS_H

// Pets: animals shown instead of the cat (a little dragon, a moose). They are not furs: a pet has its own
// shape and finer dots (3 px instead of the cat's 4), so the cat's outfits do not apply to it.
// A pet is drawn on its own see-through picture laid over the cat's, which then shows only the keyboard.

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

// The parts of a pet, in the order of pets_data.h; -1 means "do not draw"
enum { PET_PART_NONE = -1 };

// Creates the hidden picture for pets. Call once, right after the cat's picture is created.
void petCreate(lv_obj_t* parent);
// Chooses the pet by name; "", "off" or "cat" bring the cat back. False when the name is unknown (nothing changes).
bool petSelect(const char* name);
bool petActive();
const char* petName();
// Chooses a colour version of the pet that has them (the little dragon); "", "off" or "default" give the pet
// its own colours. The choice is kept while another pet or the cat is shown. False when the name is unknown.
bool petSetColor(const char* name);
const char* petColorName();
// Puts the pet where the cat sits; the screen with bars has the cat 12 px lower.
void petPlace(bool bars);
// Moves the pet up (negative) or down by so many screen pixels from its place, for hopping; 0 puts it back.
void petLift(int pixels);
// Draws the pet: face, paws and effect are values of the enums in pets_data.h, or PET_PART_NONE.
// effectColor: 0xRRGGBB to draw the effect in that one colour, or PET_OWN_COLORS for the colours it has.
const uint32_t PET_OWN_COLORS = 0xFFFFFFFFu;
void petRender(int face, int paws, int effect, uint32_t effectColor = PET_OWN_COLORS);

#endif // PETS_H
