#pragma once
// Shows the "bars" screen (see bars_layout.h) with LVGL and paints the room behind the cat.

#include <lvgl.h>

#include "bars_layout.h"

void barsScreenCreate(lv_obj_t* screen);

// Switches between the bars and the author's classic screen
void barsScreenShow(bool visible);
bool barsScreenVisible();

// White background like the author's screen instead of the coloured room
void barsScreenSetLight(bool light);
bool barsScreenIsLight();

// The user's own colours of the wall and the desk as 0xRRGGBB, or bars::NO_COLOR for what the theme has
void barsScreenSetRoom(uint32_t wall, uint32_t desk);

// The colour the texts are written in now, 0xRRGGBB: the one that surely shows on this wall and desk
uint32_t barsScreenTextColor();

// Redraws only the part that changed
void barsScreenUpdate(const BarsData& data);

// Wall and desk for the cat's own size x size picture
void barsPaintRoom(lv_color_t* pixels, int size);
