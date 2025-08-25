#!/usr/bin/env python3
"""
Create a test sprite with visible content to verify the conversion system works
"""

from PIL import Image, ImageDraw
import os

def create_test_sprite():
    """Create a 64x64 test sprite with visible content"""
    
    # Create a 64x64 RGBA image
    img = Image.new('RGBA', (64, 64), (0, 0, 0, 0))  # Transparent background
    draw = ImageDraw.Draw(img)
    
    # Draw a colorful test pattern
    # Red square in top-left
    draw.rectangle([8, 8, 24, 24], fill=(255, 0, 0, 255))
    
    # Green circle in top-right  
    draw.ellipse([40, 8, 56, 24], fill=(0, 255, 0, 255))
    
    # Blue rectangle in bottom-left
    draw.rectangle([8, 40, 24, 56], fill=(0, 0, 255, 255))
    
    # Yellow triangle in bottom-right (using polygon)
    draw.polygon([(40, 56), (48, 40), (56, 56)], fill=(255, 255, 0, 255))
    
    # White border around the edge
    draw.rectangle([0, 0, 63, 63], outline=(255, 255, 255, 255), width=2)
    
    # Add some text
    try:
        draw.text((16, 28), "TEST", fill=(255, 255, 255, 255))
    except:
        # If default font fails, draw a simple cross pattern
        draw.line([(20, 28), (44, 28)], fill=(255, 255, 255, 255), width=2)
        draw.line([(32, 20), (32, 36)], fill=(255, 255, 255, 255), width=2)
    
    return img

def main():
    print("🎨 Creating test sprite...")
    
    # Create test directories
    test_dir = "test_sprites"
    os.makedirs(test_dir, exist_ok=True)
    os.makedirs(f"{test_dir}/body", exist_ok=True)
    
    # Create test sprite
    test_sprite = create_test_sprite()
    
    # Save as PNG
    test_path = f"{test_dir}/body/standardbody1.png"
    test_sprite.save(test_path)
    
    print(f"✅ Test sprite saved to: {test_path}")
    print(f"   Size: {test_sprite.size}")
    print(f"   Mode: {test_sprite.mode}")
    
    # Create a backup of the original problematic sprite
    import shutil
    if os.path.exists("skins/skin_1/body/standardbody1.png"):
        shutil.copy2("skins/skin_1/body/standardbody1.png", "skins/skin_1/body/standardbody1_backup.png")
        print("📋 Backed up original sprite")
    
    # Replace the problematic sprite with our test sprite
    shutil.copy2(test_path, "skins/skin_1/body/standardbody1.png")
    print("🔄 Replaced problematic sprite with test sprite")
    
    print("\n🧪 Test sprite features:")
    print("   - Red square (top-left)")
    print("   - Green circle (top-right)")  
    print("   - Blue rectangle (bottom-left)")
    print("   - Yellow triangle (bottom-right)")
    print("   - White border and cross pattern")
    print("   - Opaque colors with full alpha")

if __name__ == "__main__":
    main()
