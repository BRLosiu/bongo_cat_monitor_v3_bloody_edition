#!/usr/bin/env python3
"""
Test the planar RGB565A8 format fix
Creates a simple test image and converts it to demonstrate the correct format
"""

import os
import sys
from PIL import Image, ImageDraw
import struct

def create_test_image():
    """Create a simple 64x64 test image with known patterns"""
    img = Image.new('RGBA', (64, 64), (0, 0, 0, 0))  # Transparent background
    draw = ImageDraw.Draw(img)
    
    # Draw a simple pattern
    # Red square (top-left)
    draw.rectangle([0, 0, 31, 31], fill=(255, 0, 0, 255))
    
    # Green square (top-right) 
    draw.rectangle([32, 0, 63, 31], fill=(0, 255, 0, 255))
    
    # Blue square (bottom-left)
    draw.rectangle([0, 32, 31, 63], fill=(0, 0, 255, 255))
    
    # Transparent square (bottom-right) - should show as 0x00 alpha
    draw.rectangle([32, 32, 63, 63], fill=(255, 255, 255, 0))
    
    return img

def png_to_rgb565a8_planar(img):
    """Convert PNG to LVGL RGB565A8 format (PLANAR: RGB565 plane + Alpha plane)"""
    W, H = 64, 64
    N = W * H
    
    # Separate color and alpha arrays
    color_data = bytearray(N * 2)  # RGB565 plane: 64*64*2 = 8192 bytes
    alpha_data = bytearray(N)      # Alpha plane: 64*64*1 = 4096 bytes
    
    for y in range(H):
        for x in range(W):
            pixel_index = y * W + x
            r, g, b, a = img.getpixel((x, y))
            
            # Convert to RGB565 (16-bit)
            r5 = (r >> 3) & 0x1F
            g6 = (g >> 2) & 0x3F
            b5 = (b >> 3) & 0x1F
            rgb565 = (r5 << 11) | (g6 << 5) | b5
            
            # Store RGB565 in color plane (little-endian)
            color_data[pixel_index * 2 + 0] = rgb565 & 0xFF        # Low byte
            color_data[pixel_index * 2 + 1] = (rgb565 >> 8) & 0xFF # High byte
            
            # Store alpha in alpha plane
            alpha_data[pixel_index] = a & 0xFF
    
    # Return PLANAR format: RGB565 plane + Alpha plane
    return bytes(color_data) + bytes(alpha_data)

def create_bcat_file(sprite_data, output_path):
    """Create a BCAT file with proper header"""
    with open(output_path, 'wb') as f:
        # Write BCAT header
        header = struct.pack('<4sHHHLH', 
                           b'BCAT',    # magic
                           64,         # width
                           64,         # height
                           5,          # format (LV_IMG_CF_RGB565A8)
                           12288,      # data_size
                           0)          # reserved
        f.write(header)
        
        # Write sprite data
        f.write(sprite_data)

def main():
    print("🧪 Testing Planar RGB565A8 Format Fix")
    print("=" * 50)
    
    # Create test image
    print("1. Creating test image...")
    test_img = create_test_image()
    test_img.save("test_sprite.png")
    print("   ✅ Saved test_sprite.png")
    
    # Convert to planar format
    print("2. Converting to planar RGB565A8...")
    sprite_data = png_to_rgb565a8_planar(test_img)
    print(f"   ✅ Generated {len(sprite_data)} bytes of sprite data")
    
    # Verify the format
    if len(sprite_data) != 12288:
        print(f"   ❌ Wrong size: {len(sprite_data)} (expected 12288)")
        return 1
    
    # Analyze the data
    rgb_plane = sprite_data[:8192]
    alpha_plane = sprite_data[8192:]
    
    print("3. Analyzing planar format:")
    print(f"   RGB565 plane: {len(rgb_plane)} bytes")
    print(f"   Alpha plane: {len(alpha_plane)} bytes")
    
    # Check alpha values in different quadrants
    print("4. Alpha channel analysis:")
    
    # Top-left (red) - should be opaque (0xFF)
    tl_alpha = alpha_plane[32*32 + 16]  # Middle of top-left quadrant
    print(f"   Top-left (red): alpha = 0x{tl_alpha:02x} (expected 0xFF)")
    
    # Bottom-right (transparent) - should be transparent (0x00) 
    br_alpha = alpha_plane[48*64 + 48]  # Middle of bottom-right quadrant
    print(f"   Bottom-right (transparent): alpha = 0x{br_alpha:02x} (expected 0x00)")
    
    # Create BCAT file
    print("5. Creating BCAT file...")
    create_bcat_file(sprite_data, "test_sprite.bin")
    file_size = os.path.getsize("test_sprite.bin")
    print(f"   ✅ Created test_sprite.bin ({file_size} bytes)")
    
    if file_size != 12304:  # 16 + 12288
        print(f"   ❌ Wrong file size: {file_size} (expected 12304)")
        return 1
    
    print("\n✅ Test completed successfully!")
    print("\nFiles created:")
    print("  - test_sprite.png (original test image)")
    print("  - test_sprite.bin (BCAT format, ready for ESP32)")
    print("\nTo validate the format:")
    print("  python validate_sprite_format.py test_sprite.bin")
    
    return 0

if __name__ == "__main__":
    sys.exit(main())
