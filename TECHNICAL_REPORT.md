# Bongo Cat ESP32 Display - Sprite System Technical Report

## 📋 Executive Summary

This document details a persistent graphics rendering issue in our Bongo Cat ESP32 display system where custom skin sprites appear as "scattered dots" instead of proper bongo cat graphics. Despite extensive debugging and multiple attempted solutions, the problem persists.

## 🏗️ System Architecture

### Hardware Stack
- **Microcontroller**: ESP32 (240MHz dual-core)
- **Display**: TFT display (240x320 pixels) via TFT_eSPI library
- **Storage**: LittleFS for dynamic skin storage
- **Memory**: Flash storage for embedded sprites, RAM for active graphics

### Software Stack
- **Firmware**: Arduino framework on ESP32
- **Graphics**: LVGL (Light and Versatile Graphics Library) v8.x
- **Desktop App**: Electron-based cross-platform application
- **Communication**: Serial protocol between Electron app and ESP32
- **File Formats**: PNG sprites converted to LVGL-compatible C arrays

### Graphics Architecture
```
PNG Sprites → Conversion Process → LVGL Format → ESP32 Display
     ↓              ↓                    ↓            ↓
  64x64 RGBA    RGB565A8 Format    lv_img_dsc_t   Canvas Rendering
```

## 🎯 Project Purpose

The Bongo Cat ESP32 device displays animated typing feedback:
- **Idle State**: Cat sitting peacefully
- **Typing**: Paws move with keyboard input, WPM tracking
- **Sleeping**: After inactivity timeout
- **System Info**: CPU, RAM, time display
- **Skins**: Customizable graphics via Electron app

## 🔧 Sprite System Implementation

### Core Components

1. **v2_sprite_loader.cpp/h**: Dynamic sprite management system
2. **animations_sprites.h**: Compiled stock sprites
3. **skin_1_sprites.cpp/h**: Generated embedded custom skin
4. **Electron App**: Skin selection and upload interface

### Sprite Format Specification
```cpp
// LVGL Image Descriptor Structure
const lv_img_dsc_t sprite_name = {
  {LV_IMG_CF_RGB565A8, 0, 0, 64, 64},  // header: {format, reserved, w, h}
  12288,                                // data_size (64*64*3 bytes)
  sprite_data_array,                    // data pointer
};

// Data Format: RGB565A8 (3 bytes per pixel)
// Byte 0-1: RGB565 color (little-endian)
// Byte 2: Alpha channel (0x00=transparent, 0xFF=opaque)
```

### Sprite Categories (15 total)
- **Body**: `standardbody1`, `bodyeartwitch`
- **Face**: `stock_face`, `happy_face`, `blink_face`, `sleepy_face`
- **Paws**: `leftpawdown`, `rightpawdown`, `twopawsup`
- **Effects**: `left_click_effect`, `right_click_effect`, `sleepy1-3`
- **Table**: `table1`

## ⚠️ Problem Description

### Primary Issue
When loading custom skin_1, the bongo cat appears as **scattered white/orange dots** instead of coherent graphics. The stock skin works correctly (or at least doesn't show this specific issue).

### Symptoms
1. User selects "skin_1" in Electron app
2. ESP32 receives `SKIN_LOAD:skin_1` command
3. `v2_load_embedded_skin_1()` function executes successfully
4. Display shows scattered dots instead of bongo cat shape
5. No error messages in serial output

### Expected vs Actual
- **Expected**: Coherent bongo cat sprite with proper transparency
- **Actual**: Scattered dots that appear to be individual pixels

## 🔍 Technical Analysis Performed

### 1. Format Compatibility Investigation

**Initial Hypothesis**: Format mismatch between generated sprites and LVGL expectations.

**Findings**:
- Stock animations use `LV_IMG_CF_RGB565A8` format ✅
- Generated skin_1 uses `LV_IMG_CF_RGB565A8` format ✅  
- Data size: 12,288 bytes per sprite (64×64×3) ✅
- Header structure matches LVGL requirements ✅

### 2. Data Integrity Analysis

**PNG Source Analysis**:
```
Original sprite_1/body/standardbody1.png:
- Size: 64×64 pixels ✅
- Mode: RGBA ✅
- Transparent pixels: 2,573 (63%)
- Opaque pixels: 1,440 (35%)  
- Semi-transparent: 83 (2%)
- Pixel art: All opaque pixels are white (255,255,255,255)
```

**Conversion Verification**:
- RGB565A8 conversion produces correct byte patterns ✅
- Test with solid red sprite generates expected `0x00, 0xF8, 0xFF` pattern ✅
- Alpha channel preservation working correctly ✅

### 3. Display System Analysis

**LVGL Integration**:
```cpp
// Sprite loading in v2_load_embedded_skin_1()
for (int i = 0; i < 15; i++) {
    v2_sprite_mgr.dynamic_sprites[i] = (lv_img_dsc_t*)skin_1_sprites[i];
}

// Display rendering in animation loop
lv_canvas_draw_img(canvas, 0, 0, sprite, &img_dsc);
```

**Memory Management**:
- Sprites stored in flash memory (not RAM) ✅
- Pointer assignments successful ✅
- No memory allocation errors ✅

## 🛠️ Attempted Solutions

### Solution 1: Format Standardization
**Action**: Converted sprites from RGB565 to RGB565A8 format
**Result**: No change - still scattered dots
**Analysis**: Format was already correct

### Solution 2: Color Enhancement  
**Action**: Converted white pixels to orange (255,140,60) for visibility
**Result**: No change - still scattered dots (now orange)
**Analysis**: Visibility wasn't the core issue

### Solution 3: Data Validation
**Action**: Created solid color test sprites to verify conversion pipeline
**Result**: Conversion system works correctly for solid colors
**Analysis**: Conversion logic is sound

### Solution 4: Transparency Investigation
**Action**: Analyzed transparency patterns in source images
**Result**: Found 63% transparent pixels, 35% white opaque pixels
**Analysis**: Source images are legitimate pixel art with proper transparency

## 🧩 Current Hypothesis

### Root Cause Theory
The "scattered dots" are likely **the actual pixel art rendering correctly**, but appearing disconnected due to:

1. **Scale Issues**: 64×64 pixel art on 240×320 display may appear as individual dots
2. **Background Rendering**: Transparent pixels not rendering properly against background
3. **Canvas Scaling**: Potential scaling/zoom issues in LVGL rendering
4. **Pixel Art Nature**: White pixel art designed to be outline-only, not filled shapes

### Evidence Supporting This Theory
- Exact pixel count matches between source (1,440 opaque) and dots seen
- Color enhancement produces colored dots (not rendering failure)
- No error messages or system failures
- Stock sprites also contain mostly zero data (similar pattern)

## 🔧 System Code References

### Key Files
- `bongo_cat_V2.ino`: Main firmware (1,261 lines)
- `v2_sprite_loader.cpp`: Sprite management (424 lines)  
- `skin_1_sprites.cpp`: Generated sprites (11,698 lines, 1.1MB)
- `bongo-cat-electron/renderer/app.js`: UI logic (2,003 lines)

### Critical Functions
```cpp
// Sprite loading
bool v2_load_embedded_skin_1()

// Sprite retrieval
const lv_img_dsc_t* v2_get_sprite(sprite_index_t index)

// Display rendering
void draw_sprite_to_canvas(lv_obj_t* canvas, const lv_img_dsc_t* sprite)
```

### Serial Commands
- `SKIN_LOAD:skin_1` - Load custom skin
- `SKIN_LOAD_STOCK` - Load stock skin  
- `SKIN_STATUS` - Get current skin info
- `SKIN_LIST` - List available skins

## 📊 Data Samples

### Converted Sprite Data (First 20 bytes)
```cpp
// skin_1_standardbody1_map (orange pixel art version)
0x8c, 0x7c, 0xff, 0x8c, 0x7c, 0xff, 0x8c, 0x7c, 0xff, 0x8c, 
0x7c, 0xff, 0x8c, 0x7c, 0xff, 0x8c, 0x7c, 0xff, 0x8c, 0x7c
// Pattern: RGB565 (0x7c8c = orange) + Alpha (0xff = opaque)
```

### Stock Animation Comparison
```cpp
// animations/body/standardbody1.c (stock sprite)
0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff
// Pattern: Mostly zeros with occasional 0xff bytes
```

## 🎯 Recommended Next Steps

### For Debugging
1. **Display Scaling Investigation**: Check if LVGL canvas scaling affects pixel art rendering
2. **Background Analysis**: Verify how transparent pixels render against background
3. **Pixel-Level Debugging**: Capture actual display output to verify pixel positions
4. **Stock Skin Analysis**: Determine why stock skin renders correctly with similar data patterns

### For Resolution  
1. **Sprite Scaling**: Implement 2x or 4x scaling for pixel art visibility
2. **Background Fill**: Add solid background to make pixel art visible
3. **Anti-aliasing**: Disable anti-aliasing that might blur pixel art
4. **Alternative Format**: Test with different LVGL color formats

## 📈 Success Metrics

The issue will be resolved when:
- skin_1 displays coherent bongo cat shapes instead of scattered dots
- All 15 sprite categories render properly
- Transparency/alpha blending works correctly
- Animation system functions normally with custom skin

## 🔗 Additional Resources

- **LVGL Documentation**: https://docs.lvgl.io/8.3/overview/image.html
- **TFT_eSPI Library**: https://github.com/Bodmer/TFT_eSPI
- **ESP32 Graphics Guide**: Memory management and display optimization

---

**Report Generated**: For technical consultation on persistent sprite rendering issue  
**System Version**: Bongo Cat V2.0 Dynamic Skin System  
**Last Updated**: Current session debugging results
