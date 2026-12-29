#pragma once
// An outfit of the user's own: a 64x64 picture sent by the app row by row.
// It is kept in memory only; the app sends it again after every connection.

#include <Arduino.h>
#include <lvgl.h>

void customOutfitBegin();
// "<row>:<base64 of 64 pixels, 3 bytes each: colour high byte, colour low byte, opacity>"
bool customOutfitRow(const String& text);
// CRC-32 of the whole picture as hexadecimal; the picture is used only when it matches
bool customOutfitEnd(const String& checksum);
// The picture, or nullptr when there is no complete one
const lv_img_dsc_t* customOutfitGet();
