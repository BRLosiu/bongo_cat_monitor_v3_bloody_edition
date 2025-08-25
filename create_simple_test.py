#!/usr/bin/env python3
"""
Create the simplest possible test to verify our sprite system works
"""

from PIL import Image
import os

def create_solid_color_sprite(color, name):
    """Create a 64x64 solid color sprite"""
    img = Image.new('RGBA', (64, 64), color)
    return img

def main():
    print("🧪 Creating simple solid color test sprites...")
    
    # Create test directory
    test_dir = "test_solid"
    os.makedirs(f"{test_dir}/body", exist_ok=True)
    
    # Create a bright red solid sprite
    red_sprite = create_solid_color_sprite((255, 0, 0, 255), "red")
    red_sprite.save(f"{test_dir}/body/standardbody1.png")
    
    print("✅ Created solid red test sprite")
    print("   - 64x64 pixels")
    print("   - Pure red (255,0,0,255)")
    print("   - Should be easily visible if conversion works")
    
    # Replace the skin_1 sprite
    import shutil
    if os.path.exists("skins/skin_1/body/standardbody1.png"):
        shutil.copy2("skins/skin_1/body/standardbody1.png", "skins/skin_1/body/standardbody1_complex_backup.png")
    
    shutil.copy2(f"{test_dir}/body/standardbody1.png", "skins/skin_1/body/standardbody1.png")
    print("🔄 Replaced with solid red sprite")

if __name__ == "__main__":
    main()
