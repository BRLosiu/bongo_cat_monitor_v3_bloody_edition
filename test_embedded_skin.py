#!/usr/bin/env python3
"""
Test script to verify embedded skin 1 implementation
"""

import os
import serial
import time

def test_serial_commands(port="COM3", baudrate=115200):
    """Test the embedded skin via serial commands"""
    try:
        print(f"🔌 Connecting to {port} at {baudrate} baud...")
        ser = serial.Serial(port, baudrate, timeout=5)
        time.sleep(2)  # Wait for ESP32 to initialize
        
        # Clear buffer
        ser.reset_input_buffer()
        
        print("📋 Testing SKIN_LIST command...")
        ser.write(b'SKIN_LIST\n')
        time.sleep(1)
        response = ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        print(f"Response:\n{response}")
        
        if "skin_1 (embedded)" in response:
            print("✅ Embedded skin 1 found in list!")
        else:
            print("❌ Embedded skin 1 not found in list")
            return False
        
        print("\n🎨 Testing SKIN_LOAD:skin_1 command...")
        ser.write(b'SKIN_LOAD:skin_1\n')
        time.sleep(3)  # Give time for loading
        response = ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        print(f"Response:\n{response}")
        
        if "SKIN_LOADED:skin_1" in response:
            print("✅ Embedded skin 1 loaded successfully!")
        else:
            print("❌ Failed to load embedded skin 1")
            return False
        
        print("\n📊 Testing SKIN_STATUS command...")
        ser.write(b'SKIN_STATUS\n')
        time.sleep(1)
        response = ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        print(f"Response:\n{response}")
        
        print("\n🔄 Testing switch back to stock...")
        ser.write(b'SKIN_FREE\n')
        time.sleep(2)
        response = ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        print(f"Response:\n{response}")
        
        ser.close()
        print("\n✅ All tests completed!")
        return True
        
    except Exception as e:
        print(f"❌ Error: {e}")
        return False

def verify_embedded_files():
    """Verify that embedded skin files exist and are valid"""
    print("📁 Checking embedded skin files...")
    
    required_files = [
        "embedded_skin1_sprites.h",
        "embedded_skin1_sprites.cpp"
    ]
    
    for file in required_files:
        if os.path.exists(file):
            size = os.path.getsize(file)
            print(f"✅ {file} exists ({size:,} bytes)")
        else:
            print(f"❌ {file} missing!")
            return False
    
    # Check header file content
    with open("embedded_skin1_sprites.h", "r") as f:
        content = f.read()
        if "EMBEDDED_SKIN1_SPRITE_COUNT 15" in content:
            print("✅ Header contains correct sprite count")
        else:
            print("❌ Header missing sprite count definition")
            return False
    
    return True

def verify_workflow():
    """Verify the complete workflow"""
    print("🔍 Verifying complete workflow...\n")
    
    # 1. Check embedded files
    if not verify_embedded_files():
        return False
    
    # 2. Check Arduino files have correct includes
    print("\n📄 Checking Arduino integration...")
    
    try:
        with open("v2_sprite_loader.h", "r") as f:
            content = f.read()
            if '#include "embedded_skin1_sprites.h"' in content:
                print("✅ v2_sprite_loader.h includes embedded sprites")
            else:
                print("❌ v2_sprite_loader.h missing embedded include")
                return False
        
        with open("v2_sprite_loader.cpp", "r") as f:
            content = f.read()
            if "v2_load_embedded_skin1()" in content:
                print("✅ v2_sprite_loader.cpp has embedded skin function")
            else:
                print("❌ v2_sprite_loader.cpp missing embedded function")
                return False
    
    except FileNotFoundError as e:
        print(f"❌ Missing Arduino file: {e}")
        return False
    
    print("\n🎯 Workflow verification complete!")
    print("📋 Next steps:")
    print("   1. Upload Arduino sketch (bongo_cat_V2.ino)")
    print("   2. Open Serial Monitor to verify embedded skin loads")
    print("   3. Start Electron app: cd bongo-cat-electron && npm start")
    print("   4. Connect to ESP32 and test skin switching")
    
    return True

if __name__ == "__main__":
    if verify_workflow():
        print("\n✅ Embedded skin 1 implementation is ready!")
        
        # Optionally test serial if user wants
        test_serial = input("\n🔌 Test with ESP32 via serial? (y/n): ").lower()
        if test_serial == 'y':
            port = input("Enter COM port (e.g., COM3): ") or "COM3"
            test_serial_commands(port)
    else:
        print("\n❌ Workflow verification failed!")
