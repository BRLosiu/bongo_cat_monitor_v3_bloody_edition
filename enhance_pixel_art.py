#!/usr/bin/env python3
"""
Enhance pixel art sprites by converting white pixels to visible cat colors
"""

from PIL import Image
import os

def enhance_sprite_colors(input_path, output_path):
    """Convert white pixel art to visible cat colors"""
    
    img = Image.open(input_path)
    if img.mode != 'RGBA':
        img = img.convert('RGBA')
    
    # Create new image
    enhanced = Image.new('RGBA', img.size, (0, 0, 0, 0))
    
    enhanced_pixels = 0
    
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = img.getpixel((x, y))
            
            if a > 0:  # If not transparent
                if (r, g, b) == (255, 255, 255):  # White pixel art
                    # Convert to orange cat color
                    enhanced.putpixel((x, y), (255, 140, 60, 255))  # Orange
                    enhanced_pixels += 1
                elif r > 200 and g > 200 and b > 200:  # Light gray/white-ish
                    # Convert to lighter orange
                    enhanced.putpixel((x, y), (255, 180, 120, 255))  # Light orange
                    enhanced_pixels += 1
                else:
                    # Keep other colors as-is
                    enhanced.putpixel((x, y), (r, g, b, a))
            else:
                # Keep transparent
                enhanced.putpixel((x, y), (0, 0, 0, 0))
    
    enhanced.save(output_path)
    return enhanced_pixels

def main():
    print("🎨 Enhancing pixel art sprites for better visibility...")
    
    # Create enhanced versions of key sprites
    sprites_to_enhance = [
        'skins/skin_1/body/standardbody1.png',
        'skins/skin_1/body/bodyeartwitch.png',
        'skins/skin_1/face/stock_face.png',
        'skins/skin_1/face/happy_face.png',
        'skins/skin_1/paws/leftpawdown.png',
        'skins/skin_1/paws/rightpawdown.png',
        'skins/skin_1/paws/twopawsup.png'
    ]
    
    total_enhanced = 0
    
    for sprite_path in sprites_to_enhance:
        if os.path.exists(sprite_path):
            # Backup original
            backup_path = sprite_path.replace('.png', '_white_backup.png')
            if not os.path.exists(backup_path):
                os.rename(sprite_path, backup_path)
                print(f"📋 Backed up: {os.path.basename(sprite_path)}")
            
            # Enhance colors
            enhanced_pixels = enhance_sprite_colors(backup_path, sprite_path)
            total_enhanced += enhanced_pixels
            print(f"🎨 Enhanced: {os.path.basename(sprite_path)} ({enhanced_pixels} pixels)")
    
    print(f"\n✅ Enhanced {total_enhanced} total pixels from white to orange cat colors")
    print("🐱 The bongo cat should now be visible as orange pixel art instead of scattered white dots!")

if __name__ == "__main__":
    main()
