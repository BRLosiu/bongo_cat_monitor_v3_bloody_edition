#!/usr/bin/env python3
"""
Bongo Cat V2 - PNG to Binary Skin Converter
Converts PNG sprite files to binary format for ESP32 dynamic loading

Usage: python v2_skin_converter.py [skin_name]
Examples:
  python v2_skin_converter.py "stock"  # Convert specific skin
  python v2_skin_converter.py           # Convert all skins

Creates binary files ready for ESP32 LittleFS upload
"""

import os
import struct
import sys
import json
from PIL import Image
from pathlib import Path

# BCAT Binary Format Configuration
BCAT_MAGIC = b"BCAT"
SPRITE_WIDTH = 64
SPRITE_HEIGHT = 64
SPRITE_FORMAT = 5  # LV_IMG_CF_RGB565A8
PIXEL_DATA_SIZE = SPRITE_WIDTH * SPRITE_HEIGHT * 3  # RGB565 (2) + Alpha (1) = 3 bytes per pixel
HEADER_SIZE = 16
TOTAL_FILE_SIZE = HEADER_SIZE + PIXEL_DATA_SIZE

def rgb888_to_rgb565(r, g, b):
    """Convert RGB888 to RGB565 format"""
    r = (r >> 3) & 0x1F
    g = (g >> 2) & 0x3F  
    b = (b >> 3) & 0x1F
    return (r << 11) | (g << 5) | b

def convert_png_to_bcat(png_path, output_path):
    """Convert a PNG file to BCAT binary format"""
    try:
        print(f"  📄 Converting: {os.path.basename(png_path)}")
        
        # Open and validate image
        img = Image.open(png_path)
        
        # Convert to RGBA if not already
        if img.mode != 'RGBA':
            img = img.convert('RGBA')
        
        # Validate and resize if needed
        if img.size != (SPRITE_WIDTH, SPRITE_HEIGHT):
            print(f"    ⚠️  Warning: Size {img.size}, expected ({SPRITE_WIDTH}, {SPRITE_HEIGHT})")
            img = img.resize((SPRITE_WIDTH, SPRITE_HEIGHT), Image.NEAREST)
            print(f"    🔧 Resized to {SPRITE_WIDTH}x{SPRITE_HEIGHT}")
        
        # Create BCAT header (16 bytes total)
        header = struct.pack('<4sHHHI2x', 
                           BCAT_MAGIC,        # Magic: "BCAT" (4 bytes)
                           SPRITE_WIDTH,      # Width: 64 (2 bytes)
                           SPRITE_HEIGHT,     # Height: 64 (2 bytes) 
                           SPRITE_FORMAT,     # Format: RGB565A8 (2 bytes)
                           PIXEL_DATA_SIZE)   # Data size: 12288 (4 bytes)
                           # 2x padding bytes for alignment
        
        # Convert pixel data to RGB565A8
        pixel_data = bytearray()
        
        for y in range(SPRITE_HEIGHT):
            for x in range(SPRITE_WIDTH):
                r, g, b, a = img.getpixel((x, y))
                
                # Convert to RGB565
                rgb565 = rgb888_to_rgb565(r, g, b)
                
                # Pack as little-endian RGB565 (2 bytes) + Alpha (1 byte)
                pixel_data.extend(struct.pack('<HB', rgb565, a))
        
        # Create output directory if needed
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        
        # Write binary file
        with open(output_path, 'wb') as f:
            f.write(header)
            f.write(pixel_data)
        
        file_size = len(header) + len(pixel_data)
        print(f"    ✅ → {os.path.basename(output_path)} ({file_size} bytes)")
        return True
        
    except Exception as e:
        print(f"    ❌ Error: {e}")
        return False

def get_sprite_categories():
    """Define expected sprite structure for V2"""
    return {
        'body': ['standardbody1.png', 'bodyeartwitch.png'],
        'face': ['stock_face.png', 'happy_face.png', 'blink_face.png', 'sleepy_face.png'],
        'paws': ['leftpawdown.png', 'rightpawdown.png', 'twopawsup.png'],
        'effects': ['left_click_effect.png', 'right_click_effect.png', 'sleepy1.png', 'sleepy2.png', 'sleepy3.png'],
        'table': ['table1.png'],
        # V2 New Feature: Hats (optional for now)
        'hats': []  # Will be populated if hats folder exists
    }

def scan_for_hats(skin_path):
    """Scan for hat files in the skin directory (V2 feature)"""
    hats_dir = os.path.join(skin_path, 'hats')
    hats = []
    
    if os.path.exists(hats_dir):
        for filename in os.listdir(hats_dir):
            if filename.lower().endswith('.png'):
                hats.append(filename)
        print(f"  🎩 Found {len(hats)} hat(s): {hats}")
    
    return hats

def convert_skin_folder(skin_name, skins_dir="skins", output_dir="data"):
    """Convert an entire skin folder from PNG to binary"""
    print(f"\n🎨 Converting skin: {skin_name}")
    
    skin_input_path = os.path.join(skins_dir, skin_name)
    skin_output_path = os.path.join(output_dir, skin_name)
    
    if not os.path.exists(skin_input_path):
        print(f"❌ Skin folder not found: {skin_input_path}")
        return False
    
    # Get sprite categories and scan for hats
    sprite_categories = get_sprite_categories()
    sprite_categories['hats'] = scan_for_hats(skin_input_path)
    
    # Convert each category
    total_converted = 0
    total_expected = sum(len(files) for files in sprite_categories.values())
    conversion_log = []
    
    for category, files in sprite_categories.items():
        if not files:  # Skip empty categories (like hats if none exist)
            continue
            
        category_input = os.path.join(skin_input_path, category)
        category_output = os.path.join(skin_output_path, category)
        
        if not os.path.exists(category_input):
            print(f"  ⚠️  Missing category: {category}/")
            continue
        
        print(f"  📁 Processing {category}/ ({len(files)} files)")
        
        for filename in files:
            png_path = os.path.join(category_input, filename)
            bin_filename = filename.replace('.png', '.bin')
            bin_path = os.path.join(category_output, bin_filename)
            
            if os.path.exists(png_path):
                if convert_png_to_bcat(png_path, bin_path):
                    total_converted += 1
                    conversion_log.append({
                        'category': category,
                        'file': filename,
                        'size': TOTAL_FILE_SIZE,
                        'status': 'success'
                    })
                else:
                    conversion_log.append({
                        'category': category,
                        'file': filename,
                        'status': 'failed'
                    })
            else:
                print(f"    ⚠️  Missing file: {category}/{filename}")
                conversion_log.append({
                    'category': category,
                    'file': filename,
                    'status': 'missing'
                })
    
    # Save conversion manifest
    manifest = {
        'skin_name': skin_name,
        'conversion_date': str(Path().cwd()),
        'total_converted': total_converted,
        'total_expected': total_expected,
        'files': conversion_log
    }
    
    manifest_path = os.path.join(skin_output_path, 'manifest.json')
    os.makedirs(os.path.dirname(manifest_path), exist_ok=True)
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)
    
    print(f"  📊 Converted {total_converted}/{total_expected} sprites")
    print(f"  📋 Manifest saved: {manifest_path}")
    
    success = total_converted == total_expected
    if success:
        print(f"  ✅ Skin '{skin_name}' conversion completed successfully!")
    else:
        print(f"  ⚠️  Skin '{skin_name}' conversion completed with issues")
    
    return success

def list_available_skins(skins_dir="skins"):
    """List all available skin folders"""
    if not os.path.exists(skins_dir):
        print(f"❌ Skins directory not found: {skins_dir}")
        return []
    
    skin_folders = [d for d in os.listdir(skins_dir) 
                   if os.path.isdir(os.path.join(skins_dir, d))]
    
    return sorted(skin_folders)

def main():
    """Main conversion function"""
    print("🐱 Bongo Cat V2 - PNG to Binary Skin Converter")
    print("=" * 50)
    
    # Check dependencies
    try:
        from PIL import Image
    except ImportError:
        print("❌ Error: PIL (Pillow) not found!")
        print("Install with: pip install pillow")
        sys.exit(1)
    
    # Get skin name from command line or convert all
    if len(sys.argv) > 1:
        target_skin = sys.argv[1]
        skins_to_convert = [target_skin]
    else:
        skins_to_convert = list_available_skins()
    
    if not skins_to_convert:
        print("❌ No skins found to convert!")
        sys.exit(1)
    
    print(f"🔍 Found skins to convert: {skins_to_convert}")
    
    # Convert each skin
    success_count = 0
    for skin_name in skins_to_convert:
        if convert_skin_folder(skin_name):
            success_count += 1
    
    print(f"\n🎉 Conversion Summary:")
    print(f"✅ Successfully converted: {success_count}/{len(skins_to_convert)} skins")
    
    if success_count > 0:
        print(f"\n📁 Binary files saved to: {os.path.abspath('data')}")
        print("\n🚀 Next steps for V2:")
        print("1. Upload binary files to ESP32 LittleFS")
        print("2. Update Arduino code to use dynamic loading")
        print("3. Test skin switching via serial commands")
        
        # Special note for stock (default)
        if "stock" in skins_to_convert and success_count > 0:
            print(f"\n🌟 Stock (default) is ready for ESP32!")
    else:
        print(f"\n⚠️  No skins were successfully converted. Check errors above.")

if __name__ == "__main__":
    main()
