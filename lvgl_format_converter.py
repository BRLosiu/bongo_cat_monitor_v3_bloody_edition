#!/usr/bin/env python3
"""
LVGL Format PNG to C Converter
Converts PNG files to match LVGL's exact format (RGB565, no alpha)
Generates the same format as LVGL's image converter tool

Usage: python lvgl_format_converter.py skin_1
"""

import os
import struct
import sys
from PIL import Image

# Constants matching LVGL format exactly (RGB565A8)
SPRITE_WIDTH = 64
SPRITE_HEIGHT = 64
PIXEL_DATA_SIZE = 12288  # 64*64*3 bytes per sprite (RGB565A8)

def rgb888_to_rgb565(r, g, b):
    """Convert RGB888 to RGB565 format (matches LVGL exactly)"""
    r = (r >> 3) & 0x1F
    g = (g >> 2) & 0x3F  
    b = (b >> 3) & 0x1F
    return (r << 11) | (g << 5) | b

def convert_png_to_rgb565a8_data(png_path):
    """Convert PNG to RGB565A8 data (matches LVGL animations format)"""
    try:
        print(f"  📄 Converting: {os.path.basename(png_path)}")
        
        # Open and validate image
        img = Image.open(png_path)
        print(f"    📊 Original: {img.size}, mode: {img.mode}")
        
        # Convert to RGBA (with alpha)
        if img.mode != 'RGBA':
            img = img.convert('RGBA')
            print(f"    🔄 Converted to RGBA")
        
        # Validate and resize if needed
        if img.size != (SPRITE_WIDTH, SPRITE_HEIGHT):
            print(f"    ⚠️ Resizing from {img.size} to {SPRITE_WIDTH}x{SPRITE_HEIGHT}")
            img = img.resize((SPRITE_WIDTH, SPRITE_HEIGHT), Image.Resampling.NEAREST)
        
        # Convert pixel data to RGB565A8 in PLANAR format (3 bytes per pixel)
        # LVGL expects: [all RGB565 data] + [all alpha data]
        color_data = bytearray()
        alpha_data = bytearray()
        
        for y in range(SPRITE_HEIGHT):
            for x in range(SPRITE_WIDTH):
                r, g, b, a = img.getpixel((x, y))
                
                # Convert to RGB565
                rgb565 = rgb888_to_rgb565(r, g, b)
                
                # Pack color as little-endian 16-bit (planar)
                color_data.extend(struct.pack('<H', rgb565))
                
                # Pack alpha separately (planar)
                alpha_data.append(a)
        
        # Combine: color plane first, then alpha plane
        pixel_data = color_data + alpha_data
        
        print(f"    ✅ Generated {len(pixel_data)} bytes of RGB565A8 data")
        return pixel_data
        
    except Exception as e:
        print(f"❌ Error processing {png_path}: {e}")
        return None

def generate_lvgl_format_skin(skin_name):
    """Generate LVGL format skin C files from PNG folder structure"""
    
    skin_path = f"skins/{skin_name}"
    
    if not os.path.exists(skin_path):
        print(f"❌ Skin directory not found: {skin_path}")
        return False
    
    # Sprite mapping (matches v2_sprite_loader.cpp order)
    sprites = [
        ("body", "standardbody1.png", f"{skin_name}_standardbody1"),
        ("body", "bodyeartwitch.png", f"{skin_name}_bodyeartwitch"), 
        ("face", "stock_face.png", f"{skin_name}_stock_face"),
        ("face", "happy_face.png", f"{skin_name}_happy_face"),
        ("face", "blink_face.png", f"{skin_name}_blink_face"),
        ("face", "sleepy_face.png", f"{skin_name}_sleepy_face"),
        ("paws", "leftpawdown.png", f"{skin_name}_leftpawdown"),
        ("paws", "rightpawdown.png", f"{skin_name}_rightpawdown"),
        ("paws", "twopawsup.png", f"{skin_name}_twopawsup"),
        ("effects", "left_click_effect.png", f"{skin_name}_left_click_effect"),
        ("effects", "right_click_effect.png", f"{skin_name}_right_click_effect"),
        ("effects", "sleepy1.png", f"{skin_name}_sleepy1"),
        ("effects", "sleepy2.png", f"{skin_name}_sleepy2"),
        ("effects", "sleepy3.png", f"{skin_name}_sleepy3"),
        ("table", "table1.png", f"{skin_name}_table1")
    ]
    
    print(f"🎨 Generating LVGL format {skin_name} C arrays from folder structure...")
    
    # Generate header file content
    header_content = f"""#ifndef {skin_name.upper()}_SPRITES_H
#define {skin_name.upper()}_SPRITES_H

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

#ifndef LV_ATTRIBUTE_MEM_ALIGN
#define LV_ATTRIBUTE_MEM_ALIGN
#endif

"""
    
    # Implementation content with LVGL includes/defines
    impl_content = f'''#include "{skin_name}_sprites.h"

#ifndef LV_ATTRIBUTE_MEM_ALIGN
#define LV_ATTRIBUTE_MEM_ALIGN
#endif

'''
    
    # Generate sprite array for v2_sprite_loader compatibility
    sprite_array = f"// {skin_name} sprite descriptors (matches sprite_paths order)\n"
    sprite_array += f"const lv_img_dsc_t* {skin_name}_sprites[15] = {{\n"
    
    total_size = 0
    converted_count = 0
    
    for i, (category, filename, sprite_name) in enumerate(sprites):
        png_path = os.path.join(skin_path, category, filename)
        
        if not os.path.exists(png_path):
            print(f"❌ Missing: {png_path}")
            continue
            
        pixel_data = convert_png_to_rgb565a8_data(png_path)
        if pixel_data:
            # Add extern declaration to header
            header_content += f"extern const lv_img_dsc_t {sprite_name};\n"
            
            # Generate data array with proper formatting and alignment attributes
            data_array = f"const LV_ATTRIBUTE_MEM_ALIGN LV_ATTRIBUTE_LARGE_CONST uint8_t {sprite_name}_map[] = {{\n"
            
            # Format data as hex bytes (16 per line like LVGL)
            for j in range(0, len(pixel_data), 16):
                line = "  "
                for k in range(16):
                    if j + k < len(pixel_data):
                        line += f"0x{pixel_data[j + k]:02x}, "
                    if k == 7:  # Add space in middle for readability
                        line += " "
                
                # Remove trailing comma from last line, add newline
                if j + 16 >= len(pixel_data):  # Last line
                    data_array += line.rstrip(", ") + "\n"
                else:
                    data_array += line.rstrip(" ") + "\n"
            
            data_array += "};\n\n"
            
            # Generate image descriptor (LVGL format with positional initialization)
            descriptor = f"""const lv_img_dsc_t {sprite_name} = {{
  {{LV_IMG_CF_RGB565A8, 0, 0, {SPRITE_WIDTH}, {SPRITE_HEIGHT}}},  // header: {{cf, always_zero, reserved, w, h}}
  {len(pixel_data)},                                               // data_size
  {sprite_name}_map,                                               // data
}};

"""
            
            impl_content += data_array + descriptor
            sprite_array += f"  &{sprite_name},  // {i}: {category}/{filename}\n"
            
            total_size += len(pixel_data)
            converted_count += 1
            print(f"✅ Converted: {category}/{filename} -> {sprite_name} ({len(pixel_data)} bytes)")
    
    sprite_array += "};\n\n"
    header_content += f"\n// {skin_name} sprite array (matches sprite_paths order)\n"
    header_content += f"extern const lv_img_dsc_t* {skin_name}_sprites[15];\n\n"
    header_content += f"#endif // {skin_name.upper()}_SPRITES_H\n"
    
    impl_content += sprite_array
    
    # Write files
    header_file = f"{skin_name}_sprites.h"
    impl_file = f"{skin_name}_sprites.cpp"
    
    try:
        with open(header_file, 'w') as f:
            f.write(header_content)
        
        with open(impl_file, 'w') as f:
            f.write(impl_content)
        
        print(f"\n✅ Generated LVGL format {skin_name} files:")
        print(f"   📄 {header_file} ({len(header_content)} chars)")
        print(f"   📄 {impl_file} ({len(impl_content)} chars)")
        print(f"   📊 Total pixel data size: {total_size:,} bytes")
        print(f"   🎨 Sprites: {converted_count}/15")
        
        print(f"\n🎯 Key features:")
        print(f"   - LVGL RGB565A8 format (with alpha)")
        print(f"   - lv_img_dsc_t structure")
        print(f"   - {PIXEL_DATA_SIZE} bytes per sprite")
        print(f"   - Compatible with animations sprites format")
        
        print(f"\n🚀 Next steps:")
        print(f"1. Replace old embedded_{skin_name}_sprites files with new {skin_name}_sprites files")
        print(f"2. Update #include in v2_sprite_loader.h")
        print(f"3. Update sprite array reference in v2_sprite_loader.cpp")
        print(f"4. Upload and test with SKIN_LOAD:{skin_name}")
        
        return True
        
    except Exception as e:
        print(f"❌ Error writing files: {e}")
        return False

def main():
    if len(sys.argv) != 2:
        print("Usage: python lvgl_format_converter.py <skin_name>")
        print("Example: python lvgl_format_converter.py skin_1")
        sys.exit(1)
    
    skin_name = sys.argv[1]
    
    if generate_lvgl_format_skin(skin_name):
        print(f"\n🎉 Successfully generated LVGL format skin: {skin_name}")
    else:
        print(f"\n❌ Failed to generate skin: {skin_name}")
        sys.exit(1)

if __name__ == "__main__":
    main()
