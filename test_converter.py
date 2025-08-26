#!/usr/bin/env python3
"""
Test script for the skin converter
Creates a test ZIP file and tests conversion
"""

import os
import json
import zipfile
import tempfile
from PIL import Image
from skin_converter_gui import SkinConverter

def create_test_sprite(filename, color=(255, 0, 0, 255)):
    """Create a test 64x64 PNG sprite"""
    img = Image.new('RGBA', (64, 64), color)
    img.save(filename)
    return filename

def create_test_zip():
    """Create a test ZIP file with all required sprites"""
    temp_dir = tempfile.mkdtemp()
    zip_path = os.path.join(temp_dir, "test_skin.zip")
    
    # Create required directory structure
    sprites = {
        'body': ['standardbody1', 'bodyeartwitch'],
        'face': ['stock_face', 'happy_face', 'blink_face', 'sleepy_face'],
        'paws': ['leftpawdown', 'rightpawdown', 'twopawsup'],
        'effects': ['left_click_effect', 'right_click_effect', 'sleepy1', 'sleepy2', 'sleepy3'],
        'table': ['table1']
    }
    
    with zipfile.ZipFile(zip_path, 'w') as zip_file:
        for category, sprite_list in sprites.items():
            for i, sprite in enumerate(sprite_list):
                # Create test PNG with different colors for each sprite
                color = (
                    (i * 50) % 255,
                    (i * 80) % 255,
                    (i * 120) % 255,
                    255
                )
                
                png_path = os.path.join(temp_dir, f"{sprite}.png")
                create_test_sprite(png_path, color)
                zip_file.write(png_path, f"{category}/{sprite}.png")
                os.remove(png_path)
    
    return zip_path

def test_converter():
    """Test the skin converter"""
    print("🧪 Testing Skin Converter...")
    
    # Create test ZIP
    print("1. Creating test ZIP file...")
    zip_path = create_test_zip()
    print(f"   Created: {zip_path}")
    
    # Initialize converter
    converter = SkinConverter()
    
    # Test validation
    print("2. Testing ZIP validation...")
    errors, found_sprites = converter.validate_zip_structure(zip_path)
    if errors:
        print(f"   ❌ Validation failed: {errors}")
        return False
    else:
        print(f"   ✅ Validation passed - found {sum(len(s) for s in found_sprites.values())} sprites")
    
    # Test conversion
    print("3. Testing conversion...")
    try:
        def progress_callback(progress, message):
            if progress % 20 == 0:  # Print every 20%
                print(f"   Progress: {progress:.0f}% - {message}")
        
        transfer_data = converter.convert_zip_to_transfer_data(
            zip_path, "test_skin", progress_callback
        )
        
        # Validate output
        assert transfer_data['skin_name'] == 'test_skin'
        assert transfer_data['total_files'] == 15
        assert transfer_data['chunk_size'] == 75
        assert len(transfer_data['files']) == 15
        
        # Check each file
        total_chunks = 0
        for file_data in transfer_data['files']:
            assert file_data['size'] == 12288  # 64*64*3
            assert file_data['chunk_count'] == 164  # ceil(12288/75)
            assert len(file_data['chunks']) == 164
            total_chunks += file_data['chunk_count']
        
        assert transfer_data['total_chunks'] == total_chunks
        
        print(f"   ✅ Conversion successful!")
        print(f"   📊 Stats: {transfer_data['total_files']} files, {transfer_data['total_chunks']} chunks")
        
        # Save test output
        output_path = "test_transfer.json"
        with open(output_path, 'w') as f:
            json.dump(transfer_data, f, indent=2)
        print(f"   💾 Saved test output: {output_path}")
        
        return True
        
    except Exception as e:
        print(f"   ❌ Conversion failed: {e}")
        return False
    
    finally:
        # Cleanup
        if os.path.exists(zip_path):
            os.remove(zip_path)

if __name__ == "__main__":
    success = test_converter()
    if success:
        print("\n🎉 All tests passed! The converter is ready to use.")
    else:
        print("\n💥 Tests failed! Check the errors above.")
