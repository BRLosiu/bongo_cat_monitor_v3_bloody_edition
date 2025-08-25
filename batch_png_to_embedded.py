#!/usr/bin/env python3
"""
Batch PNG to Embedded C Arrays Converter
Handles organized folder structures for Bongo Cat skins
Generates proper LVGL-compatible embedded C arrays

Usage: python batch_png_to_embedded.py [skin_name]
Example: python batch_png_to_embedded.py skin_1
"""

import os
import struct
import sys
from PIL import Image

# Constants matching LVGL format
SPRITE_WIDTH = 64
SPRITE_HEIGHT = 64
SPRITE_FORMAT = 5  # LV_IMG_CF_RGB565A8
PIXEL_DATA_SIZE = 12288  # 64*64*3 bytes per sprite

def rgb888_to_rgb565(r, g, b):
    """Convert RGB888 to RGB565 format"""
    r = (r >> 3) & 0x1F
    g = (g >> 2) & 0x3F  
    b = (b >> 3) & 0x1F
    return (r << 11) | (g << 5) | b

def convert_png_to_pixel_data(png_path):
    """Convert PNG to raw pixel data (RGB565A8 format)"""
    try:
        print(f"  📄 Converting: {os.path.basename(png_path)}")
        
        # Open and validate image
        img = Image.open(png_path)
        print(f"    📊 Original: {img.size}, mode: {img.mode}")
        
        # For palette mode images, convert to RGBA properly
        if img.mode == 'P':
            # Check if it has transparency
            if 'transparency' in img.info:
                img = img.convert('RGBA')
                print(f"    🔄 Converted palette with transparency to RGBA")
            else:
                img = img.convert('RGB').convert('RGBA')
                print(f"    🔄 Converted palette to RGBA")
        elif img.mode != 'RGBA':
            img = img.convert('RGBA')
            print(f"    🔄 Converted {img.mode} to RGBA")
        
        # Validate and resize if needed
        if img.size != (SPRITE_WIDTH, SPRITE_HEIGHT):
            print(f"    ⚠️ Resizing from {img.size} to {SPRITE_WIDTH}x{SPRITE_HEIGHT}")
            img = img.resize((SPRITE_WIDTH, SPRITE_HEIGHT), Image.Resampling.NEAREST)
        
        # Convert pixel data to RGB565A8 in PLANAR format
        # LVGL expects: [all RGB565 data] + [all alpha data]
        color_data = bytearray()
        alpha_data = bytearray()
        non_transparent_pixels = 0
        
        for y in range(SPRITE_HEIGHT):
            for x in range(SPRITE_WIDTH):
                r, g, b, a = img.getpixel((x, y))
                
                if a > 0:  # Count non-transparent pixels
                    non_transparent_pixels += 1
                
                # Convert to RGB565
                rgb565 = rgb888_to_rgb565(r, g, b)
                
                # Pack color as little-endian 16-bit (planar)
                color_data.extend(struct.pack('<H', rgb565))
                
                # Pack alpha separately (planar)
                alpha_data.append(a)
        
        # Combine: color plane first, then alpha plane
        pixel_data = color_data + alpha_data
        
        total_pixels = SPRITE_WIDTH * SPRITE_HEIGHT
        opacity_percent = (non_transparent_pixels / total_pixels) * 100
        print(f"    🎨 Non-transparent pixels: {non_transparent_pixels}/{total_pixels} ({opacity_percent:.1f}%)")
        
        if non_transparent_pixels == 0:
            print(f"    ⚠️ WARNING: Image appears to be completely transparent!")
        
        return pixel_data
    
    except Exception as e:
        print(f"❌ Error processing {png_path}: {e}")
        return None

def generate_embedded_skin(skin_name):
    """Generate embedded skin C files from organized PNG folder structure"""
    
    skin_path = f"skins/{skin_name}"
    
    if not os.path.exists(skin_path):
        print(f"❌ Skin directory not found: {skin_path}")
        return False
    
    # Sprite mapping (matches v2_sprite_loader.cpp order)
    sprites = [
        ("body", "standardbody1.png", f"embedded_{skin_name}_standardbody1_data"),
        ("body", "bodyeartwitch.png", f"embedded_{skin_name}_bodyeartwitch_data"), 
        ("face", "stock_face.png", f"embedded_{skin_name}_stock_face_data"),
        ("face", "happy_face.png", f"embedded_{skin_name}_happy_face_data"),
        ("face", "blink_face.png", f"embedded_{skin_name}_blink_face_data"),
        ("face", "sleepy_face.png", f"embedded_{skin_name}_sleepy_face_data"),
        ("paws", "leftpawdown.png", f"embedded_{skin_name}_leftpawdown_data"),
        ("paws", "rightpawdown.png", f"embedded_{skin_name}_rightpawdown_data"),
        ("paws", "twopawsup.png", f"embedded_{skin_name}_twopawsup_data"),
        ("effects", "left_click_effect.png", f"embedded_{skin_name}_left_click_effect_data"),
        ("effects", "right_click_effect.png", f"embedded_{skin_name}_right_click_effect_data"),
        ("effects", "sleepy1.png", f"embedded_{skin_name}_sleepy1_data"),
        ("effects", "sleepy2.png", f"embedded_{skin_name}_sleepy2_data"),
        ("effects", "sleepy3.png", f"embedded_{skin_name}_sleepy3_data"),
        ("table", "table1.png", f"embedded_{skin_name}_table1_data")
    ]
    
    print(f"🎨 Generating embedded {skin_name} C arrays from folder structure...")
    
    # Generate header file
    header_content = f"""#ifndef EMBEDDED_{skin_name.upper()}_SPRITES_H
#define EMBEDDED_{skin_name.upper()}_SPRITES_H

#include <Arduino.h>
#include <lvgl.h>

// Embedded {skin_name} sprite data (RGB565A8 pixel data)
// Generated from skins/{skin_name}/ PNG files
// Optimized for LVGL compatibility

"""
    
    # Implementation content with same includes/defines as stock sprites
    impl_content = f'''#include "embedded_{skin_name}_sprites.h"

#ifndef LV_ATTRIBUTE_MEM_ALIGN
#define LV_ATTRIBUTE_MEM_ALIGN
#endif

#ifndef LV_ATTRIBUTE_LARGE_CONST
#define LV_ATTRIBUTE_LARGE_CONST
#endif

// Embedded {skin_name} sprite pixel data arrays

'''
    
    # Generate sprite descriptors and data arrays
    sprite_array = f"// Embedded {skin_name} sprite descriptors (matches sprite_paths order)\n"
    sprite_array += f"const lv_img_dsc_t* embedded_{skin_name}_sprites[15] = {{\n"
    
    total_size = 0
    converted_count = 0
    
    for i, (category, filename, array_name) in enumerate(sprites):
        png_path = os.path.join(skin_path, category, filename)
        
        if not os.path.exists(png_path):
            print(f"❌ Missing: {png_path}")
            continue
            
        pixel_data = convert_png_to_pixel_data(png_path)
        if pixel_data:
            print(f"✅ Converted: {category}/{filename} -> {array_name} ({len(pixel_data)} bytes)")
            
            # Generate C array with same attributes as stock sprites
            c_array = f"const LV_ATTRIBUTE_MEM_ALIGN LV_ATTRIBUTE_LARGE_CONST uint8_t {array_name}[] = {{\n"
            
            # Add data in rows of 12 bytes for readability
            for j in range(0, len(pixel_data), 12):
                row = pixel_data[j:j+12]
                hex_values = [f"0x{byte:02x}" for byte in row]
                c_array += "  " + ", ".join(hex_values)
                if j + 12 < len(pixel_data):
                    c_array += ","
                c_array += "\n"
            
            c_array += "};\n\n"
            
            # Add extern declaration for data array
            header_content += f"extern const uint8_t {array_name}[];\n"
            
            # Add data array to implementation
            impl_content += c_array
            
            # Create sprite descriptor name
            desc_name = array_name.replace("_data", "")
            
            # Add sprite descriptor (using positional initialization for Arduino compatibility)
            sprite_desc = f"""const lv_img_dsc_t {desc_name} = {{
  {{LV_IMG_CF_RGB565A8, 0, 0, 64, 64}},  // header: {{cf, always_zero, reserved, w, h}}
  {len(pixel_data)},                      // data_size
  {array_name},                           // data
}};

"""
            
            # Add extern declaration for descriptor
            header_content += f"extern const lv_img_dsc_t {desc_name};\n"
            
            impl_content += sprite_desc
            
            # Add to sprite array
            sprite_array += f"  &{desc_name}"
            if i < len(sprites) - 1:
                sprite_array += ","
            sprite_array += f"  // {i}: {category}/{filename}\n"
            
            total_size += len(pixel_data)
            converted_count += 1
    
    if converted_count == 0:
        print("❌ No sprites were converted successfully")
        return False
    
    sprite_array += "};\n\n"
    
    # Add sprite array declaration to header
    header_content += f"\n// Embedded {skin_name} sprite array (matches sprite_paths order)\n"
    header_content += f"extern const lv_img_dsc_t* embedded_{skin_name}_sprites[15];\n\n"
    
    # Add metadata
    header_content += f"// Embedded {skin_name} metadata\n"
    header_content += f"#define EMBEDDED_{skin_name.upper()}_SPRITE_COUNT {converted_count}\n"
    header_content += f"#define EMBEDDED_{skin_name.upper()}_SPRITE_SIZE {PIXEL_DATA_SIZE}  // {SPRITE_WIDTH}*{SPRITE_HEIGHT}*3 bytes per sprite\n"
    header_content += f"#define EMBEDDED_{skin_name.upper()}_TOTAL_SIZE {total_size}  // Total pixel data bytes\n\n"
    
    header_content += f"\n#endif // EMBEDDED_{skin_name.upper()}_SPRITES_H\n"
    
    # Add sprite array to implementation
    impl_content += "\n" + sprite_array
    
    # Write files
    header_file = f"embedded_{skin_name}_sprites.h"
    impl_file = f"embedded_{skin_name}_sprites.cpp"
    
    with open(header_file, "w") as f:
        f.write(header_content)
    
    with open(impl_file, "w") as f:
        f.write(impl_content)
    
    print(f"\n✅ Generated embedded {skin_name} files:")
    print(f"   📄 {header_file} ({len(header_content)} chars)")
    print(f"   📄 {impl_file} ({len(impl_content)} chars)")
    print(f"   📊 Total pixel data size: {total_size:,} bytes")
    print(f"   🎨 Sprites: {converted_count}/15")
    
    print(f"\n🎯 Key features:")
    print(f"   - Direct PNG folder processing (no binary conversion needed)")
    print(f"   - Proper LVGL RGB565A8 format")
    print(f"   - PROGMEM flash storage optimization")
    print(f"   - Maintains your organized folder structure")
    
    return True

def main():
    if len(sys.argv) > 1:
        skin_name = sys.argv[1]
    else:
        skin_name = "skin_1"  # Default
    
    print("🐱 Batch PNG to Embedded C Arrays Converter")
    print("=" * 50)
    
    success = generate_embedded_skin(skin_name)
    
    if success:
        print(f"\n🚀 Next steps:")
        print(f"1. Include embedded_{skin_name}_sprites.h in your Arduino project")
        print(f"2. Update v2_sprite_loader.cpp to support embedded_{skin_name}")
        print(f"3. Upload and test with SKIN_LOAD:{skin_name}")
    else:
        print(f"\n❌ Failed to generate embedded {skin_name}")
        return 1
    
    return 0

if __name__ == "__main__":
    exit(main())
