#pragma once
// The "bars" screen: a clock, typing speed and one row per computer part, like health bars in a game.
// Plain C++ without LVGL, so that it can also be compiled and checked on a computer.
// The app draws the same picture in renderer/bars-layout.js - change both together.

#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "bars_font.h"

struct BarsData {
    int hour = 0;
    int minute = 0;
    bool showTime = true;
    bool hours24 = true;
    int wpm = 0;
    bool showWpm = true;
    // What stands beside the clock: the typing speed, or another number about typing that the app sends
    // ready to show. An empty value means the speed. Below it the best speed of the day, unless HIDDEN.
    char typingLabel[6] = "WPM";
    char typingValue[8] = "";
    int top = -1;
    // Values to show, or HIDDEN when the user switched them off. 0 degrees means "no reading".
    static const int HIDDEN = -1;
    int cpu = HIDDEN, cpuTemp = HIDDEN;
    int gpu = HIDDEN, gpuTemp = HIDDEN;
    int ram = HIDDEN;
    int keys = HIDDEN; // Pressed since the app was started
};

namespace bars {

struct Theme {
    uint32_t wall, desk, ink, text, label, wpm, empty, frame;   // frame: the line around a bar
    uint32_t cool, warm, hot;
    uint32_t cpu, gpu, ram;
};
// The dark theme is made for the screens these cats have. Seen from where one sits, such a screen turns every
// colour with some blue in it into a bright blue: greys, the purple the wall used to have, even amber and coral.
// What stays apart there, measured on a photo of the colour card (see the app's src/color-card.js): white, pure
// cyan, pure green, yellow and orange without blue in them, and, as the only dark colours, very dark blues.
// So: a very dark wall, bars and numbers in those pure colours, and a desk without blue in it.
// Later 172 colours were shown on a real cat and photographed by a camera that looks at it from lower down than
// its owner does. From there only pure black stays dark: the dark blue wall of before (0x1A1630) came out a bright
// blue, with texts and bars hard to tell from it, and so did the empty part of a bar. Black is as dark from the
// owner's seat. So the wall and the empty part of a bar are black; the line around a bar is a blue that shows on
// black from both places (the ink, nearly black, would not from the seat); the desk is an orange that the white
// cat and the keys stand apart from at both.
const Theme DARK = {0x000000, 0xE07000, 0x000000, 0xFFFFFF, 0x5CC8FF, 0xFFD000, 0x000000, 0x4A3F97,
                    0x00FF00, 0xFFD000, 0xFF7A6B, 0x00FFFF, 0xFFD000, 0x00FF00};
// White all over like the author's screen, with the colours it uses for the numbers
const Theme LIGHT = {0xFFFFFF, 0xFFFFFF, 0x000000, 0x000000, 0x666666, 0x000000, 0xE4E4E4, 0x000000,
                     0x008A2E, 0xC46A00, 0xD32020, 0x0066CC, 0xFF6600, 0x009900};
// The user's own colours for the wall and the desk; NO_COLOR leaves what the theme has.
// On a wall of the user's the texts take the colours that read well there: those of the dark theme on a dark
// wall, those of the light one on a light wall. The empty part of a bar is the wall, a little darker, and the line
// around a bar is nearly black, as it has always been on such walls.
const uint32_t NO_COLOR = 0xFFFFFFFFu;
inline int brightness(uint32_t color) {
    return (int)((((color >> 16) & 0xFF) * 299 + ((color >> 8) & 0xFF) * 587 + (color & 0xFF) * 114) / 1000);
}
inline uint32_t darker(uint32_t color, int percent) {
    const uint32_t r = ((color >> 16) & 0xFF) * (100 - percent) / 100, g = ((color >> 8) & 0xFF) * (100 - percent) / 100, b = (color & 0xFF) * (100 - percent) / 100;
    return (r << 16) | (g << 8) | b;
}
inline Theme withRoom(const Theme& base, uint32_t wall, uint32_t desk) {
    Theme theme = base;
    if (wall != NO_COLOR) {
        const bool dark = brightness(wall) < 140;
        theme = dark ? DARK : LIGHT;
        theme.wall = wall;
        theme.empty = darker(wall, dark ? 35 : 6);
        theme.frame = dark ? 0x17131A : 0x000000;
        theme.desk = base.desk;
    }
    if (desk != NO_COLOR) theme.desk = desk;
    return theme;
}

const int LEFT = 10, RIGHT = 230, HEIGHT = 118;
const int BAR_X = 52, BAR_WIDTH = 126, SEGMENTS = 12;

inline int textWidth(const char* text, int dot) { return (int)strlen(text) * 6 * dot - dot; }

// fill(x, y, width, height, color) is called for every rectangle, back to front
template <typename Fill>
void text(const char* characters, int x, int y, int dot, uint32_t color, Fill fill) {
    for (const char* c = characters; *c; ++c, x += 6 * dot) {
        const uint8_t* rows = barsGlyph(*c);
        for (int row = 0; rows && row < 7; ++row) {
            // Neighbouring dots are drawn as one rectangle
            for (int column = 0; column < 5; ++column) {
                int length = 0;
                while (column + length < 5 && (rows[row] >> (4 - column - length)) & 1) ++length;
                if (length) fill(x + column * dot, y + row * dot, length * dot, dot, color);
                column += length;
            }
        }
    }
}

template <typename Fill>
void textRight(const char* characters, int right, int y, int dot, uint32_t color, Fill fill) {
    text(characters, right - textWidth(characters, dot), y, dot, color, fill);
}

template <typename Fill>
void row(const Theme& theme, const char* name, int usage, uint32_t color, const char* value, uint32_t valueColor, int y, Fill fill) {
    text(name, LEFT, y, 2, theme.text, fill);
    if (usage != BarsData::HIDDEN) {
        fill(BAR_X, y - 1, BAR_WIDTH, 16, theme.frame);
        fill(BAR_X + 2, y + 1, BAR_WIDTH - 4, 12, theme.empty);
        const int full = (usage * SEGMENTS + 50) / 100;
        for (int i = 0; i < full && i < SEGMENTS; ++i) fill(BAR_X + 4 + i * 10, y + 3, 8, 8, color);
    }
    textRight(value, RIGHT, y, 2, valueColor, fill);
}

inline uint32_t heat(const Theme& theme, int degrees) {
    return degrees <= 0 ? theme.label : degrees < 60 ? theme.cool : degrees < 75 ? theme.warm : theme.hot;
}

template <typename Fill>
void draw(const BarsData& data, const Theme& theme, Fill fill) {
    char buffer[16];
    int timeRight = LEFT;
    if (data.showTime) {
        const int hour12 = data.hour % 12 ? data.hour % 12 : 12;
        snprintf(buffer, sizeof(buffer), data.hours24 ? "%02d:%02d" : "%d:%02d", data.hours24 ? data.hour : hour12, data.minute);
        text(buffer, LEFT, 8, 4, theme.text, fill);
        timeRight = LEFT + textWidth(buffer, 4);
        if (!data.hours24) {
            text(data.hour < 12 ? "AM" : "PM", timeRight + 6, 22, 2, theme.label, fill);
            timeRight += 6 + textWidth("AM", 2);
        }
    }
    if (data.showWpm) {
        if (data.typingValue[0]) snprintf(buffer, sizeof(buffer), "%s", data.typingValue);
        else snprintf(buffer, sizeof(buffer), "%d", data.wpm);
        // With the best speed of the day below it, the number moves up to make room
        const int y = data.top == BarsData::HIDDEN ? 11 : 5;
        textRight(buffer, RIGHT, y, 3, theme.wpm, fill);
        const int labelRight = RIGHT - textWidth(buffer, 3) - 10;
        // With a long time next to it there is no room for the label
        if (labelRight - textWidth(data.typingLabel, 2) >= timeRight + 8) textRight(data.typingLabel, labelRight, y + 7, 2, theme.label, fill);
        if (data.top != BarsData::HIDDEN) {
            snprintf(buffer, sizeof(buffer), "%d", data.top);
            textRight(buffer, RIGHT, 30, 2, theme.wpm, fill);
            const int topRight = RIGHT - textWidth(buffer, 2) - 8;
            if (topRight - textWidth("TOP", 2) >= timeRight + 8) textRight("TOP", topRight, 30, 2, theme.label, fill);
        }
    }

    const bool shown[] = {data.cpu != BarsData::HIDDEN || data.cpuTemp != BarsData::HIDDEN,
                          data.gpu != BarsData::HIDDEN || data.gpuTemp != BarsData::HIDDEN,
                          data.ram != BarsData::HIDDEN, data.keys != BarsData::HIDDEN};
    const int count = shown[0] + shown[1] + shown[2] + shown[3];
    const bool hasTop = data.showTime || data.showWpm;
    const int step = count > 3 ? 17 : 19;
    int y = !hasTop ? 10 : count > 3 ? 50 : 54;

    // The bar already shows the usage, so the number on the right is the temperature when there is one
    auto part = [&](const char* name, int usage, int degrees, uint32_t color) {
        if (degrees != BarsData::HIDDEN) {
            if (degrees > 0) snprintf(buffer, sizeof(buffer), "%d%c", degrees, BARS_DEGREE);
            else snprintf(buffer, sizeof(buffer), "-%c", BARS_DEGREE);
            row(theme, name, usage, color, buffer, heat(theme, degrees), y, fill);
        } else {
            snprintf(buffer, sizeof(buffer), "%d%%", usage);
            row(theme, name, usage, color, buffer, theme.text, y, fill);
        }
        y += step;
    };
    if (shown[0]) part("CPU", data.cpu, data.cpuTemp, theme.cpu);
    if (shown[1]) part("GPU", data.gpu, data.gpuTemp, theme.gpu);
    if (shown[2]) part("RAM", data.ram, BarsData::HIDDEN, theme.ram);
    if (shown[3]) {
        snprintf(buffer, sizeof(buffer), "%d", data.keys);
        row(theme, "KEYS", BarsData::HIDDEN, 0, buffer, theme.text, y, fill);
    }
}

// The room behind the cat: wall above the edge of the desk, on the cat's own 64x64 grid.
// The edge itself is part of the cat's picture; only the strip left of it has to be drawn.
inline int deskRow(int column) { return column >= 61 ? 45 + (column - 61) / 4 : column < 0 ? 29 : 30 + column / 4; }

}  // namespace bars
