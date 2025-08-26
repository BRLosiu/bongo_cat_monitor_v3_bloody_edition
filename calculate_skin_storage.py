#!/usr/bin/env python3
"""
Calculate ESP32 LittleFS storage capacity for Bongo Cat skins
"""

def calculate_skin_storage():
    print("🐱 Bongo Cat Skin Storage Calculator")
    print("=" * 50)
    
    # Skin storage requirements
    sprites_per_skin = 15
    bytes_per_sprite = 12304  # 16-byte BCAT header + 12,288 bytes sprite data
    bytes_per_skin = sprites_per_skin * bytes_per_sprite
    
    print(f"📊 Per-Skin Storage Requirements:")
    print(f"   Sprites per skin: {sprites_per_skin}")
    print(f"   Bytes per sprite: {bytes_per_sprite:,} bytes")
    print(f"   Total per skin: {bytes_per_skin:,} bytes ({bytes_per_skin/1024:.1f} KB)")
    
    # Typical ESP32 LittleFS sizes (depends on partition scheme)
    littlefs_sizes = {
        "Default (1.2MB app / 1.5MB SPIFFS)": 1536 * 1024,  # ~1.5MB
        "Minimal SPIFFS (3MB app / 1MB SPIFFS)": 1024 * 1024,  # ~1MB  
        "Large SPIFFS (1MB app / 3MB SPIFFS)": 3072 * 1024,  # ~3MB
        "Huge APP (4MB app / 0.5MB SPIFFS)": 512 * 1024,   # ~512KB
    }
    
    print(f"\n💾 ESP32 Flash Partition Options:")
    for name, size in littlefs_sizes.items():
        usable_size = size * 0.9  # Reserve 10% for filesystem overhead
        max_skins = int(usable_size // bytes_per_skin)
        
        print(f"\n📱 {name}:")
        print(f"   Total LittleFS: {size/1024:.1f} KB")
        print(f"   Usable space: {usable_size/1024:.1f} KB (90%)")
        print(f"   Maximum skins: {max_skins} skins")
        
        if max_skins > 0:
            remaining_space = usable_size - (max_skins * bytes_per_skin)
            print(f"   Remaining space: {remaining_space/1024:.1f} KB")
    
    # Memory usage during operation
    print(f"\n🧠 Runtime Memory Usage:")
    print(f"   Only 1 skin loaded at a time")
    print(f"   RAM per loaded skin: {bytes_per_skin/1024:.1f} KB")
    print(f"   ESP32 has ~300KB free RAM - plenty for skin loading")
    
    # Storage optimization
    print(f"\n🎯 Storage Optimization Options:")
    print(f"   1. Compressed sprites (PNG compression): ~30-50% smaller")
    print(f"   2. Selective sprite loading: Load only needed sprites")
    print(f"   3. Cloud storage: Store skins online, download on demand")
    print(f"   4. SD card: External storage for unlimited skins")
    
    # Recommended configuration
    print(f"\n⭐ Recommended Configuration:")
    print(f"   Partition: 'Large SPIFFS' (1MB app / 3MB LittleFS)")
    print(f"   Capacity: ~16 skins + stock sprites")
    print(f"   Usage: Perfect for personal customization + sharing")

if __name__ == "__main__":
    calculate_skin_storage()
