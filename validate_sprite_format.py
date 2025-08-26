#!/usr/bin/env python3
"""
Sprite Format Validator
Validates BCAT sprite files for correct LVGL RGB565A8 planar format
"""

import struct
import sys
import os
from pathlib import Path

def validate_bcat_file(filepath):
    """Validate a BCAT sprite file format"""
    print(f"🔍 Validating: {filepath}")
    
    if not os.path.exists(filepath):
        print(f"❌ File not found: {filepath}")
        return False
    
    # Check file size
    file_size = os.path.getsize(filepath)
    expected_size = 16 + 12288  # BCAT header + sprite data
    print(f"📏 File size: {file_size} bytes (expected: {expected_size})")
    
    if file_size != expected_size:
        print(f"❌ Wrong file size: got {file_size}, expected {expected_size}")
        return False
    
    with open(filepath, 'rb') as f:
        # Read BCAT header (16 bytes)
        header_data = f.read(16)
        if len(header_data) != 16:
            print("❌ Failed to read BCAT header")
            return False
        
        # Unpack header
        magic, width, height, format_id, data_size, reserved = struct.unpack('<4sHHHLH', header_data)
        
        print(f"🔧 BCAT Header:")
        print(f"   Magic: {magic}")
        print(f"   Width: {width}")
        print(f"   Height: {height}")  
        print(f"   Format: {format_id}")
        print(f"   Data Size: {data_size}")
        print(f"   Reserved: {reserved}")
        
        # Validate header
        if magic != b'BCAT':
            print(f"❌ Invalid magic: {magic} (expected: b'BCAT')")
            return False
        
        if width != 64 or height != 64:
            print(f"❌ Invalid dimensions: {width}x{height} (expected: 64x64)")
            return False
        
        if format_id != 5:  # LV_IMG_CF_RGB565A8
            print(f"❌ Invalid format: {format_id} (expected: 5 for RGB565A8)")
            return False
        
        if data_size != 12288:
            print(f"❌ Invalid data size: {data_size} (expected: 12288)")
            return False
        
        print("✅ BCAT header is valid")
        
        # Read sprite data
        sprite_data = f.read(12288)
        if len(sprite_data) != 12288:
            print(f"❌ Failed to read sprite data: got {len(sprite_data)} bytes")
            return False
        
        # Analyze planar format
        rgb_plane = sprite_data[:8192]   # First 8192 bytes: RGB565 data
        alpha_plane = sprite_data[8192:]  # Last 4096 bytes: Alpha data
        
        print(f"🎨 RGB565 Plane Analysis:")
        rgb_sample = rgb_plane[:16]  # First 8 pixels
        print(f"   First 16 bytes (8 pixels): {' '.join(f'{b:02x}' for b in rgb_sample)}")
        
        print(f"🌟 Alpha Plane Analysis:")
        alpha_sample = alpha_plane[:16]  # First 16 pixels alpha
        print(f"   First 16 bytes: {' '.join(f'{b:02x}' for b in alpha_sample)}")
        
        # Check for common alpha patterns
        alpha_zeros = alpha_plane.count(0x00)
        alpha_full = alpha_plane.count(0xFF)
        print(f"   Transparent pixels (0x00): {alpha_zeros}/{len(alpha_plane)} ({alpha_zeros/len(alpha_plane)*100:.1f}%)")
        print(f"   Opaque pixels (0xFF): {alpha_full}/{len(alpha_plane)} ({alpha_full/len(alpha_plane)*100:.1f}%)")
        
        # Detect interleaved format (old bug)
        if detect_interleaved_pattern(sprite_data):
            print("⚠️  WARNING: Data appears to be in INTERLEAVED format (old bug)")
            print("    Expected: [RGB565 plane][Alpha plane]")
            print("    Found: [RGB565_lo, RGB565_hi, Alpha] per pixel")
            return False
        
        print("✅ Data appears to be in correct PLANAR format")
        return True

def detect_interleaved_pattern(data):
    """Detect if data is in old interleaved format [lo,hi,alpha] per pixel"""
    # In interleaved format, every 3rd byte should be alpha
    # Check bytes at positions 2, 5, 8, 11... (every 3rd)
    alpha_positions = []
    for i in range(2, min(300, len(data)), 3):  # Check first 100 pixels
        alpha_positions.append(data[i])
    
    # In interleaved format, these should look like alpha values
    # Count how many are 0x00 or 0xFF (common alpha values)
    extreme_alpha = sum(1 for a in alpha_positions if a in [0x00, 0xFF])
    
    # If more than 50% are extreme alpha values, likely interleaved
    if len(alpha_positions) > 0:
        extreme_ratio = extreme_alpha / len(alpha_positions)
        print(f"🔍 Interleave test: {extreme_alpha}/{len(alpha_positions)} extreme alpha ({extreme_ratio*100:.1f}%)")
        return extreme_ratio > 0.5
    
    return False

def main():
    if len(sys.argv) != 2:
        print("Usage: python validate_sprite_format.py <path_to_bcat_file>")
        print("\nExample:")
        print("  python validate_sprite_format.py data/stock/body/standardbody1.bin")
        print("  python validate_sprite_format.py skins/skin2/sprites/body_standardbody1.bin")
        sys.exit(1)
    
    filepath = sys.argv[1]
    
    print("=" * 60)
    print("🔧 BCAT Sprite Format Validator")
    print("=" * 60)
    
    is_valid = validate_bcat_file(filepath)
    
    print("=" * 60)
    if is_valid:
        print("✅ File is VALID and ready for LVGL")
    else:
        print("❌ File has FORMAT ISSUES")
        print("\nIf this is an uploaded skin showing 'scattered dots',")
        print("the issue is likely the interleaved vs planar format bug.")
        print("Regenerate the skin with the fixed converter.")
    
    print("=" * 60)
    
    return 0 if is_valid else 1

if __name__ == "__main__":
    sys.exit(main())
