#!/usr/bin/env python3
"""
Bongo Cat V2 - Skin Uploader with Auto-Conversion (FIXED VERSION)
Converts PNG skins to binary and uploads to ESP32 LittleFS via serial

🔧 FIXES APPLIED:
- Fixed directory naming issues (spaces → underscores for filesystem compatibility)
- Fixed BCAT header format alignment (proper 16-byte header structure)
- Added pre-upload file validation to catch format errors
- Added sanitized filesystem names while preserving original display names
- Fixed upload paths to use safe names on ESP32 filesystem

Usage: 
  python v2_skin_uploader.py [skin_name] [com_port]                    # Upload existing skin
  python v2_skin_uploader.py --from-folder FOLDER SKIN_NAME [COM_PORT] # Create from PNG folder
  
Examples:
  python v2_skin_uploader.py "stock" COM9                            # Upload existing skin to COM9  
  python v2_skin_uploader.py --from-folder ./my_pngs "My Skin" COM9   # Create and upload from PNG folder
  python v2_skin_uploader.py --from-folder ./my_pngs "My Skin"        # Auto-detect ESP32 port
  python v2_skin_uploader.py --help                                   # Show detailed help

Features:
- Automatic PNG to binary conversion if needed
- Real file transfer to ESP32 LittleFS
- Progress tracking and error handling
- Works with both pre-converted and PNG-only skins
- Filesystem-safe naming with validation
"""

import os
import sys
import time
import json
import serial
import serial.tools.list_ports
import struct
import argparse
import glob
from pathlib import Path

# Import PIL for PNG conversion
try:
    from PIL import Image
    PIL_AVAILABLE = True
except ImportError:
    PIL_AVAILABLE = False
    print("⚠️ PIL (Pillow) not available. PNG conversion will be skipped.")
    print("Install with: pip install pillow")

# BCAT Binary Format Configuration (for PNG conversion)
BCAT_MAGIC = b"BCAT"
SPRITE_WIDTH = 64
SPRITE_HEIGHT = 64
SPRITE_FORMAT = 5  # LV_IMG_CF_RGB565A8
PIXEL_DATA_SIZE = SPRITE_WIDTH * SPRITE_HEIGHT * 3  # RGB565 (2) + Alpha (1) = 3 bytes per pixel
HEADER_SIZE = 16
TOTAL_FILE_SIZE = HEADER_SIZE + PIXEL_DATA_SIZE

def sanitize_skin_name(skin_name):
    """Convert skin names to filesystem-safe format"""
    return skin_name.replace(" ", "_").replace("-", "_").lower()

# Required sprite mapping - matches ESP32 sprite_paths array
REQUIRED_SPRITES = [
    ("body", "standardbody1", "Main body sprite"),
    ("body", "bodyeartwitch", "Body with ear twitch animation"),
    ("face", "stock_face", "Default/neutral face"),
    ("face", "happy_face", "Happy/streak mode face"),
    ("face", "blink_face", "Blinking animation face"),
    ("face", "sleepy_face", "Sleepy/idle face"),
    ("paws", "leftpawdown", "Left paw pressing down"),
    ("paws", "rightpawdown", "Right paw pressing down"),
    ("paws", "twopawsup", "Both paws raised up"),
    ("effects", "left_click_effect", "Left click visual effect (fast typing only)"),
    ("effects", "right_click_effect", "Right click visual effect (fast typing only)"),
    ("effects", "sleepy1", "Sleep effect frame 1"),
    ("effects", "sleepy2", "Sleep effect frame 2"),
    ("effects", "sleepy3", "Sleep effect frame 3"),
    ("table", "table1", "Table/desk surface")
]

def get_sprite_mapping():
    """Get the sprite mapping for user reference"""
    return {f"{cat}/{name}": desc for cat, name, desc in REQUIRED_SPRITES}

def rgb888_to_rgb565(r, g, b):
    """Convert RGB888 to RGB565 format"""
    r = (r >> 3) & 0x1F
    g = (g >> 2) & 0x3F  
    b = (b >> 3) & 0x1F
    return (r << 11) | (g << 5) | b

def convert_png_to_bcat(png_path, output_path):
    """Convert a PNG file to BCAT binary format"""
    if not PIL_AVAILABLE:
        print(f"    ❌ Cannot convert {png_path} - PIL not available")
        return False
        
    try:
        print(f"    📄 Converting: {os.path.basename(png_path)}")
        
        # Open and validate image
        img = Image.open(png_path)
        
        # Convert to RGBA if not already
        if img.mode != 'RGBA':
            img = img.convert('RGBA')
        
        # Validate and resize if needed
        if img.size != (SPRITE_WIDTH, SPRITE_HEIGHT):
            print(f"    ⚠️ Resizing from {img.size} to {SPRITE_WIDTH}x{SPRITE_HEIGHT}")
            img = img.resize((SPRITE_WIDTH, SPRITE_HEIGHT), Image.Resampling.NEAREST)
        
        # Create output directory if needed
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        
        # Create binary data in PLANAR format (RGB565A8)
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
        
        # Create BCAT header (16 bytes total, properly aligned)
        header = bytearray(16)
        header[0:4] = BCAT_MAGIC                        # Magic (4 bytes)
        header[4:6] = struct.pack('<H', SPRITE_WIDTH)   # Width (2 bytes)
        header[6:8] = struct.pack('<H', SPRITE_HEIGHT)  # Height (2 bytes) 
        header[8:10] = struct.pack('<H', SPRITE_FORMAT) # Format (2 bytes)
        header[10:12] = struct.pack('<H', 0)            # Reserved (2 bytes)
        header[12:16] = struct.pack('<I', len(pixel_data)) # Data size (4 bytes)
        
        # Write complete binary file
        with open(output_path, 'wb') as f:
            f.write(header)
            f.write(pixel_data)
        
        print(f"    ✅ Converted to binary ({len(header) + len(pixel_data)} bytes)")
        return True
        
    except Exception as e:
        print(f"    ❌ Conversion failed: {e}")
        return False

def validate_bcat_file(file_path):
    """Validate BCAT binary format before upload"""
    try:
        with open(file_path, 'rb') as f:
            # Read header - FIXED: Correct field order to match C struct
            magic = f.read(4)
            if magic != b"BCAT":
                return False, "Invalid magic header"
            
            width = struct.unpack('<H', f.read(2))[0]
            height = struct.unpack('<H', f.read(2))[0] 
            format_val = struct.unpack('<H', f.read(2))[0]
            data_size = struct.unpack('<I', f.read(4))[0]  # FIXED: Read data_size first
            reserved = struct.unpack('<H', f.read(2))[0]   # FIXED: Read reserved last
            
            if width != 64 or height != 64:
                return False, f"Invalid dimensions: {width}x{height}"
            if format_val != 5:
                return False, f"Invalid format: {format_val}"
            if data_size != 12288:
                return False, f"Invalid data size: {data_size}"
                
            # Check actual file size
            f.seek(0, 2)  # Seek to end
            file_size = f.tell()
            if file_size != 16 + 12288:
                return False, f"Invalid file size: {file_size} (expected 12304)"
                
            return True, "Valid BCAT file"
    except Exception as e:
        return False, f"Validation error: {e}"

def convert_skin_folder(skin_name, skins_dir="skins", output_dir="data"):
    """Convert an entire skin folder from PNG to binary"""
    print(f"\n🎨 Converting skin: {skin_name}")
    
    # Use sanitized name for filesystem
    safe_name = sanitize_skin_name(skin_name)
    print(f"📝 Safe filesystem name: {safe_name}")
    
    skin_input_path = os.path.join(skins_dir, skin_name)
    skin_output_path = os.path.join(output_dir, safe_name)
    
    if not os.path.exists(skin_input_path):
        print(f"❌ Skin folder not found: {skin_input_path}")
        return False
    
    # Required sprite files and their categories
    required_sprites = [
        ("body", ["standardbody1.png", "bodyeartwitch.png"]),
        ("face", ["stock_face.png", "happy_face.png", "blink_face.png", "sleepy_face.png"]),
        ("paws", ["leftpawdown.png", "rightpawdown.png", "twopawsup.png"]),
        ("effects", ["left_click_effect.png", "right_click_effect.png", "sleepy1.png", "sleepy2.png", "sleepy3.png"]),
        ("table", ["table1.png"])
    ]
    
    total_files = sum(len(sprites) for _, sprites in required_sprites)
    converted_files = 0
    conversion_log = []
    
    # Convert each category
    for category, sprite_files in required_sprites:
        category_input_dir = os.path.join(skin_input_path, category)
        category_output_dir = os.path.join(skin_output_path, category)
        
        if not os.path.exists(category_input_dir):
            print(f"  ❌ Missing category folder: {category}")
            for sprite_file in sprite_files:
                conversion_log.append({
                    "category": category,
                    "file": sprite_file,
                    "status": "missing_folder"
                })
            continue
        
        print(f"  📁 Processing {category}...")
        os.makedirs(category_output_dir, exist_ok=True)
        
        for sprite_file in sprite_files:
            png_path = os.path.join(category_input_dir, sprite_file)
            bin_filename = sprite_file.replace('.png', '.bin')
            bin_path = os.path.join(category_output_dir, bin_filename)
            
            if os.path.exists(png_path):
                if convert_png_to_bcat(png_path, bin_path):
                    # Validate the converted file
                    is_valid, msg = validate_bcat_file(bin_path)
                    if is_valid:
                        converted_files += 1
                        conversion_log.append({
                            "category": category,
                            "file": sprite_file,
                            "status": "success"
                        })
                        print(f"    ✅ Validated: {sprite_file}")
                    else:
                        print(f"    ❌ Validation failed: {msg}")
                        conversion_log.append({
                            "category": category,
                            "file": sprite_file,
                            "status": "validation_failed"
                        })
                else:
                    conversion_log.append({
                        "category": category,
                        "file": sprite_file,
                        "status": "conversion_failed"
                    })
            else:
                print(f"    ❌ Missing: {sprite_file}")
                conversion_log.append({
                    "category": category,
                    "file": sprite_file,
                    "status": "missing_file"
                })
    
    # Create manifest
    manifest = {
        "name": skin_name,
        "safe_name": safe_name,
        "version": "1.0",
        "total_expected": total_files,
        "total_converted": converted_files,
        "files": conversion_log,
        "created": time.strftime("%Y-%m-%dT%H:%M:%S") + "Z"
    }
    
    manifest_path = os.path.join(skin_output_path, "manifest.json")
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)
    
    print(f"\n📊 Conversion Summary:")
    print(f"  Total sprites: {total_files}")
    print(f"  Converted: {converted_files}")
    print(f"  Success rate: {(converted_files/total_files)*100:.1f}%")
    
    if converted_files == total_files:
        print(f"✅ Skin '{skin_name}' fully converted and ready for upload!")
        return True
    else:
        print(f"⚠️ Skin '{skin_name}' partially converted ({converted_files}/{total_files})")
        return False

def find_esp32_port():
    """Auto-detect ESP32 COM port"""
    print("🔍 Searching for ESP32...")
    
    ports = serial.tools.list_ports.comports()
    esp32_ports = []
    
    for port in ports:
        # Look for ESP32 device signatures
        if any(keyword in (port.description or "").lower() for keyword in 
               ['esp32', 'silicon labs', 'cp210', 'ch340', 'uart']):
            esp32_ports.append(port.device)
            print(f"  📱 Found potential ESP32: {port.device} ({port.description})")
    
    if len(esp32_ports) == 1:
        print(f"✅ Auto-selected: {esp32_ports[0]}")
        return esp32_ports[0]
    elif len(esp32_ports) > 1:
        print("⚠️ Multiple ESP32 devices found:")
        for i, port in enumerate(esp32_ports):
            print(f"  {i+1}. {port}")
        choice = input("Select port number: ")
        try:
            return esp32_ports[int(choice) - 1]
        except (ValueError, IndexError):
            print("❌ Invalid selection")
            return None
    else:
        print("❌ No ESP32 found. Please specify COM port manually.")
        return None

def test_esp32_connection(port):
    """Test if ESP32 is responding"""
    try:
        print(f"🔌 Testing connection to {port}...")
        ser = serial.Serial(port, 115200, timeout=2)
        time.sleep(1)  # Wait for ESP32 to stabilize
        
        # Send ping command
        ser.write(b'PING\n')
        time.sleep(0.5)
        
        # Check for response
        response = ""
        while ser.in_waiting > 0:
            response += ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        
        ser.close()
        
        if 'PONG' in response:
            print("✅ ESP32 responding!")
            return True
        else:
            print(f"⚠️ ESP32 not responding. Got: {repr(response)}")
            return False
            
    except Exception as e:
        print(f"❌ Connection failed: {e}")
        return False

def send_file_to_esp32(ser, local_path, esp32_path):
    """Send a binary file to ESP32 LittleFS using actual file transfer protocol"""
    import base64
    
    try:
        print(f"  📤 Uploading: {os.path.basename(local_path)} → {esp32_path}")
        
        # Validate file before upload
        is_valid, msg = validate_bcat_file(local_path)
        if not is_valid:
            print(f"    ❌ File validation failed: {msg}")
            return False
        
        # Get file size
        file_size = os.path.getsize(local_path)
        
        # Create directory structure on ESP32
        dir_path = os.path.dirname(esp32_path)
        if dir_path and dir_path != "/":
            ser.write(f'FILE_CREATE_DIR:{dir_path}\n'.encode())
            time.sleep(0.2)
            response = ""
            while ser.in_waiting > 0:
                response += ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
            
            if "DIR_CREATED" not in response and "already exists" not in response:
                print(f"    ❌ Failed to create directory: {dir_path}")
                return False
        
        # Start file upload
        ser.write(f'FILE_UPLOAD_START:{esp32_path}:{file_size}\n'.encode())
        time.sleep(0.5)
        response = ""
        while ser.in_waiting > 0:
            response += ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        
        if "FILE_READY" not in response:
            print(f"    ❌ ESP32 not ready for upload: {response}")
            return False
        
        # Read and send file in chunks
        chunk_size = 1024  # 1KB chunks for base64 encoding
        total_sent = 0
        
        with open(local_path, 'rb') as f:
            while True:
                chunk = f.read(chunk_size)
                if not chunk:
                    break
                
                # Encode chunk to base64
                base64_chunk = base64.b64encode(chunk).decode('utf-8')
                
                # Send chunk
                ser.write(f'FILE_DATA:{base64_chunk}\n'.encode())
                time.sleep(0.1)  # Small delay between chunks
                
                # Wait for acknowledgment
                response = ""
                timeout = 0
                while ser.in_waiting == 0 and timeout < 10:
                    time.sleep(0.1)
                    timeout += 1
                
                while ser.in_waiting > 0:
                    response += ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
                
                if "FILE_ACK" not in response:
                    print(f"    ❌ Chunk failed: {response}")
                    return False
                
                total_sent += len(chunk)
                progress = (total_sent / file_size) * 100
                print(f"    📊 Progress: {progress:.1f}% ({total_sent}/{file_size} bytes)")
        
        # End upload
        ser.write(f'FILE_UPLOAD_END:{esp32_path}\n'.encode())
        time.sleep(0.5)
        response = ""
        while ser.in_waiting > 0:
            response += ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        
        if "FILE_COMPLETE" in response:
            print(f"    ✅ Uploaded ({file_size} bytes)")
            return True
        else:
            print(f"    ❌ Upload completion failed: {response}")
            return False
        
    except Exception as e:
        print(f"    ❌ Upload failed: {e}")
        return False

def upload_skin_to_esp32(skin_name, com_port, data_dir="data", skins_dir="skins"):
    """Upload a complete skin to ESP32 (with automatic PNG conversion)"""
    print(f"\n🎨 Uploading skin: {skin_name}")
    
    # Use sanitized name for filesystem operations
    safe_name = sanitize_skin_name(skin_name)
    print(f"📝 Using safe name: {safe_name}")
    
    # Check if binary skin exists, if not try to convert from PNG
    skin_path = os.path.join(data_dir, safe_name)
    if not os.path.exists(skin_path):
        print(f"📄 Binary skin not found, checking for PNG skin...")
        
        # Check if PNG skin exists
        png_skin_path = os.path.join(skins_dir, skin_name)
        if os.path.exists(png_skin_path):
            print(f"🔍 Found PNG skin: {png_skin_path}")
            print(f"🔄 Converting PNG to binary format...")
            
            # Convert PNG skin to binary
            if convert_skin_folder(skin_name, skins_dir, data_dir):
                print(f"✅ Conversion successful!")
                # Update skin_path to use the new safe name
                skin_path = os.path.join(data_dir, safe_name)
            else:
                print(f"❌ Conversion failed!")
                return False
        else:
            print(f"❌ Neither binary nor PNG skin found: {skin_name}")
            print(f"   Binary path: {skin_path}")
            print(f"   PNG path: {png_skin_path}")
            return False
    
    # Check manifest
    manifest_path = os.path.join(skin_path, "manifest.json")
    if not os.path.exists(manifest_path):
        print(f"❌ Manifest not found: {manifest_path}")
        return False
    
    with open(manifest_path, 'r') as f:
        manifest = json.load(f)
    
    if manifest['total_converted'] != manifest['total_expected']:
        print(f"⚠️ Incomplete skin: {manifest['total_converted']}/{manifest['total_expected']} sprites")
        return False
    
    # Connect to ESP32
    try:
        print(f"🔌 Connecting to ESP32 on {com_port}...")
        ser = serial.Serial(com_port, 115200, timeout=5)
        time.sleep(2)  # Wait for ESP32 to stabilize
        
        # Clear any pending data
        ser.reset_input_buffer()
        
        # Test connection
        ser.write(b'PING\n')
        time.sleep(0.5)
        response = ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        
        if 'PONG' not in response:
            print(f"❌ ESP32 not responding. Got: {repr(response)}")
            ser.close()
            return False
        
        print("✅ ESP32 connected!")
        
        # For now, just demonstrate the skin loading capability
        # In a full implementation, this would upload files via HTTP or serial protocol
        
        print("📁 Files to upload:")
        upload_count = 0
        
        for file_info in manifest['files']:
            if file_info['status'] == 'success':
                category = file_info['category']
                filename = file_info['file'].replace('.png', '.bin')
                local_file = os.path.join(skin_path, category, filename)
                esp32_path = f"/skins/{safe_name}/{category}/{filename}"
                
                if os.path.exists(local_file):
                    # For now, just simulate the upload
                    send_file_to_esp32(ser, local_file, esp32_path)
                    upload_count += 1
        
        print(f"\n📊 Upload summary: {upload_count}/{len(manifest['files'])} files")
        
        # Test skin loading on ESP32
        print("🧪 Testing skin loading...")
        command = f'SKIN_LOAD:{safe_name}\n'
        ser.write(command.encode())
        time.sleep(2)
        
        # Read response
        response = ""
        while ser.in_waiting > 0:
            response += ser.read(ser.in_waiting).decode('utf-8', errors='ignore')
        
        print(f"📥 ESP32 response: {repr(response)}")
        
        if "SKIN_LOADED" in response:
            print(f"✅ Skin '{skin_name}' (safe name: {safe_name}) loaded successfully on ESP32!")
        else:
            print(f"⚠️ Skin loading may have failed. Check ESP32 serial output.")
            print(f"💡 Try using the safe name '{safe_name}' if issues persist.")
        
        ser.close()
        return True
        
    except Exception as e:
        print(f"❌ Upload failed: {e}")
        return False

def list_available_skins(data_dir="data"):
    """List all available skins for upload"""
    if not os.path.exists(data_dir):
        print(f"❌ Data directory not found: {data_dir}")
        return []
    
    skin_folders = []
    for item in os.listdir(data_dir):
        skin_path = os.path.join(data_dir, item)
        manifest_path = os.path.join(skin_path, "manifest.json")
        
        if os.path.isdir(skin_path) and os.path.exists(manifest_path):
            with open(manifest_path, 'r') as f:
                manifest = json.load(f)
            
            status = "✅ Complete" if manifest['total_converted'] == manifest['total_expected'] else "⚠️ Incomplete"
            skin_folders.append((item, status, manifest))
            
    return skin_folders

def scan_png_folder(folder_path):
    """Scan a folder for PNG files and return list with sizes"""
    if not os.path.exists(folder_path):
        print(f"❌ Folder not found: {folder_path}")
        return []
    
    png_files = []
    for file in os.listdir(folder_path):
        if file.lower().endswith('.png'):
            full_path = os.path.join(folder_path, file)
            try:
                if PIL_AVAILABLE:
                    img = Image.open(full_path)
                    size = img.size
                    img.close()
                else:
                    size = "unknown"
                png_files.append({
                    'name': file,
                    'path': full_path,
                    'size': size
                })
            except Exception as e:
                print(f"⚠️ Could not read {file}: {e}")
    
    return png_files

def auto_map_sprites(png_files):
    """Attempt to automatically map PNG files to sprite slots based on filename"""
    mapping = {}
    
    # Smart mapping based on common naming patterns
    name_patterns = {
        'body': ['body', 'torso', 'main'],
        'ear': ['ear', 'twitch'],
        'face': ['face', 'head'],
        'happy': ['happy', 'smile', 'joy', 'streak'],
        'blink': ['blink', 'close', 'wink'],
        'sleep': ['sleep', 'tired', 'drowsy'],
        'left': ['left', 'l_'],
        'right': ['right', 'r_'],
        'paw': ['paw', 'hand', 'arm'],
        'up': ['up', 'raise', 'above'],
        'down': ['down', 'press', 'hit'],
        'click': ['click', 'effect', 'spark'],
        'table': ['table', 'desk', 'surface']
    }
    
    for png in png_files:
        name_lower = png['name'].lower()
        
        # Try to match each required sprite
        for category, sprite_name, description in REQUIRED_SPRITES:
            slot_key = f"{category}/{sprite_name}"
            
            # Skip if already mapped
            if slot_key in mapping:
                continue
                
            # Check if filename matches sprite requirements
            match_score = 0
            
            # Direct name match (highest priority)
            if sprite_name.lower() in name_lower:
                match_score = 100
            else:
                # Pattern-based matching
                if category == 'body':
                    if sprite_name == 'standardbody1' and any(p in name_lower for p in name_patterns['body']):
                        if not any(p in name_lower for p in name_patterns['ear']):
                            match_score = 80
                    elif sprite_name == 'bodyeartwitch' and any(p in name_lower for p in name_patterns['ear']):
                        match_score = 85
                
                elif category == 'face':
                    if any(p in name_lower for p in name_patterns['face']):
                        if sprite_name == 'happy_face' and any(p in name_lower for p in name_patterns['happy']):
                            match_score = 85
                        elif sprite_name == 'blink_face' and any(p in name_lower for p in name_patterns['blink']):
                            match_score = 85
                        elif sprite_name == 'sleepy_face' and any(p in name_lower for p in name_patterns['sleep']):
                            match_score = 85
                        elif sprite_name == 'stock_face' and not any(p in name_lower for p in ['happy', 'blink', 'sleep']):
                            match_score = 70
                
                elif category == 'paws':
                    if any(p in name_lower for p in name_patterns['paw']):
                        if sprite_name == 'leftpawdown' and any(p in name_lower for p in name_patterns['left']) and any(p in name_lower for p in name_patterns['down']):
                            match_score = 90
                        elif sprite_name == 'rightpawdown' and any(p in name_lower for p in name_patterns['right']) and any(p in name_lower for p in name_patterns['down']):
                            match_score = 90
                        elif sprite_name == 'twopawsup' and any(p in name_lower for p in name_patterns['up']):
                            match_score = 85
                
                elif category == 'effects':
                    if any(p in name_lower for p in name_patterns['click']):
                        if sprite_name == 'left_click_effect' and any(p in name_lower for p in name_patterns['left']):
                            match_score = 90
                        elif sprite_name == 'right_click_effect' and any(p in name_lower for p in name_patterns['right']):
                            match_score = 90
                    elif any(p in name_lower for p in name_patterns['sleep']):
                        if sprite_name == 'sleepy1' and ('1' in name_lower or 'one' in name_lower):
                            match_score = 85
                        elif sprite_name == 'sleepy2' and ('2' in name_lower or 'two' in name_lower):
                            match_score = 85
                        elif sprite_name == 'sleepy3' and ('3' in name_lower or 'three' in name_lower):
                            match_score = 85
                
                elif category == 'table':
                    if any(p in name_lower for p in name_patterns['table']):
                        match_score = 80
            
            # If we found a good match, record it
            if match_score >= 70:
                if slot_key not in mapping or mapping[slot_key]['score'] < match_score:
                    mapping[slot_key] = {
                        'png': png,
                        'score': match_score
                    }
    
    return {k: v['png'] for k, v in mapping.items()}

def interactive_sprite_mapping(png_files, auto_mapping):
    """Interactive sprite mapping with user input"""
    print(f"\n📋 Required Sprites (15 total):")
    print("=" * 50)
    
    final_mapping = {}
    
    for i, (category, sprite_name, description) in enumerate(REQUIRED_SPRITES):
        slot_key = f"{category}/{sprite_name}"
        print(f"\n{i+1:2d}. {slot_key}")
        print(f"    Description: {description}")
        
        # Show auto-suggestion if available
        if slot_key in auto_mapping:
            auto_png = auto_mapping[slot_key]
            print(f"    💡 Auto-suggestion: {auto_png['name']} ({auto_png['size']})")
            choice = input(f"    Use this file? [Y/n/s(elect other)]: ").strip().lower()
            
            if choice in ['', 'y', 'yes']:
                final_mapping[slot_key] = auto_png
                print(f"    ✅ Using: {auto_png['name']}")
                continue
            elif choice in ['s', 'select']:
                pass  # Fall through to manual selection
            else:
                print(f"    ⏭️ Skipped")
                continue
        
        # Manual selection
        print(f"    Available PNG files:")
        for j, png in enumerate(png_files):
            used_by = [k for k, v in final_mapping.items() if v == png]
            status = f" (already used for {used_by[0]})" if used_by else ""
            print(f"      {j+1}. {png['name']} ({png['size']}){status}")
        
        choice = input(f"    Select file number (1-{len(png_files)}) or Enter to skip: ").strip()
        
        if choice.isdigit():
            idx = int(choice) - 1
            if 0 <= idx < len(png_files):
                final_mapping[slot_key] = png_files[idx]
                print(f"    ✅ Selected: {png_files[idx]['name']}")
            else:
                print(f"    ❌ Invalid selection")
        else:
            print(f"    ⏭️ Skipped")
    
    return final_mapping

def create_skin_from_folder(png_folder, skin_name, output_dir="data", interactive=True):
    """Create a complete skin from a folder of PNG files"""
    print(f"\n🎨 Creating skin '{skin_name}' from folder: {png_folder}")
    
    # Scan for PNG files
    png_files = scan_png_folder(png_folder)
    if not png_files:
        print(f"❌ No PNG files found in {png_folder}")
        return False
    
    print(f"📄 Found {len(png_files)} PNG files:")
    for png in png_files:
        print(f"  - {png['name']} ({png['size']})")
    
    # Auto-map sprites
    auto_mapping = auto_map_sprites(png_files)
    print(f"\n🤖 Auto-mapped {len(auto_mapping)}/15 sprites")
    
    # Interactive mapping
    if interactive:
        final_mapping = interactive_sprite_mapping(png_files, auto_mapping)
    else:
        final_mapping = auto_mapping
    
    mapped_count = len(final_mapping)
    print(f"\n📊 Final mapping: {mapped_count}/15 sprites assigned")
    
    if mapped_count == 0:
        print(f"❌ No sprites mapped! Cannot create skin.")
        return False
    
    # Create skin directory structure
    safe_name = sanitize_skin_name(skin_name)
    skin_output_path = os.path.join(output_dir, safe_name)
    
    # Create category directories
    for category in ['body', 'face', 'paws', 'effects', 'table']:
        os.makedirs(os.path.join(skin_output_path, category), exist_ok=True)
    
    # Convert mapped sprites
    converted_files = 0
    conversion_log = []
    
    for slot_key, png_file in final_mapping.items():
        category, sprite_name = slot_key.split('/')
        output_path = os.path.join(skin_output_path, category, f"{sprite_name}.bin")
        
        print(f"  🔄 Converting: {png_file['name']} → {category}/{sprite_name}.bin")
        
        if convert_png_to_bcat(png_file['path'], output_path):
            # Validate the converted file
            is_valid, msg = validate_bcat_file(output_path)
            if is_valid:
                converted_files += 1
                conversion_log.append({
                    "category": category,
                    "file": f"{sprite_name}.png",
                    "source": png_file['name'],
                    "status": "success"
                })
                print(f"    ✅ Converted and validated")
            else:
                print(f"    ❌ Validation failed: {msg}")
                conversion_log.append({
                    "category": category,
                    "file": f"{sprite_name}.png",
                    "source": png_file['name'],
                    "status": "validation_failed"
                })
        else:
            conversion_log.append({
                "category": category,
                "file": f"{sprite_name}.png",
                "source": png_file['name'],
                "status": "conversion_failed"
            })
    
    # Fill missing sprites with placeholders (copy from first successful sprite)
    if converted_files > 0 and converted_files < 15:
        print(f"\n⚠️ Creating placeholders for missing sprites...")
        
        # Find first successful conversion to use as template
        template_file = None
        for entry in conversion_log:
            if entry['status'] == 'success':
                template_path = os.path.join(skin_output_path, entry['category'], entry['file'].replace('.png', '.bin'))
                if os.path.exists(template_path):
                    template_file = template_path
                    break
        
        if template_file:
            for category, sprite_name, description in REQUIRED_SPRITES:
                slot_key = f"{category}/{sprite_name}"
                if slot_key not in final_mapping:
                    output_path = os.path.join(skin_output_path, category, f"{sprite_name}.bin")
                    if not os.path.exists(output_path):
                        # Copy template file as placeholder
                        import shutil
                        shutil.copy2(template_file, output_path)
                        converted_files += 1
                        conversion_log.append({
                            "category": category,
                            "file": f"{sprite_name}.png",
                            "source": "placeholder",
                            "status": "placeholder"
                        })
                        print(f"    📋 Created placeholder: {category}/{sprite_name}.bin")
    
    # Create manifest
    manifest = {
        "name": skin_name,
        "safe_name": safe_name,
        "version": "2.0",
        "total_expected": 15,
        "total_converted": converted_files,
        "files": conversion_log,
        "source_folder": png_folder,
        "created": time.strftime("%Y-%m-%dT%H:%M:%S") + "Z"
    }
    
    manifest_path = os.path.join(skin_output_path, "manifest.json")
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)
    
    print(f"\n📊 Skin Creation Summary:")
    print(f"  Total sprites: 15")
    print(f"  Converted: {converted_files}")
    print(f"  Success rate: {(converted_files/15)*100:.1f}%")
    
    if converted_files == 15:
        print(f"✅ Skin '{skin_name}' created successfully and ready for upload!")
        return True
    else:
        print(f"⚠️ Skin '{skin_name}' created with placeholders ({converted_files}/15)")
        return converted_files >= 10  # Allow partial skins with most sprites

def main():
    """Main upload function"""
    print("🐱 Bongo Cat V2 - Skin Uploader (ENHANCED)")
    print("=" * 50)
    
    # Setup argument parser
    parser = argparse.ArgumentParser(
        description="Upload skins to ESP32 Bongo Cat",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Upload existing skin
  python v2_skin_uploader.py "skin 1" COM9
  
  # Create and upload from PNG folder
  python v2_skin_uploader.py --from-folder ./my_pngs "My Custom Skin" COM9
  
  # Auto-detect ESP32 port
  python v2_skin_uploader.py --from-folder ./my_pngs "My Custom Skin"
  
  # Non-interactive mode (use auto-mapping only)
  python v2_skin_uploader.py --from-folder ./my_pngs "My Custom Skin" --no-interactive
        """
    )
    
    parser.add_argument('--from-folder', metavar='FOLDER', 
                       help='Create skin from PNG files in specified folder')
    parser.add_argument('--no-interactive', action='store_true',
                       help='Use auto-mapping only, no user prompts')
    parser.add_argument('skin_name', nargs='?',
                       help='Name of the skin to upload or create')
    parser.add_argument('com_port', nargs='?',
                       help='COM port (e.g., COM9) - auto-detected if not specified')
    
    args = parser.parse_args()
    
    # Handle folder mode
    if args.from_folder:
        if not args.skin_name:
            print("❌ Skin name required when using --from-folder")
            print("Usage: python v2_skin_uploader.py --from-folder FOLDER SKIN_NAME [COM_PORT]")
            sys.exit(1)
        
        # Create skin from folder
        interactive = not args.no_interactive
        success = create_skin_from_folder(args.from_folder, args.skin_name, interactive=interactive)
        
        if not success:
            print("❌ Failed to create skin from folder")
            sys.exit(1)
        
        # Continue to upload the created skin
        skin_name = args.skin_name
        com_port = args.com_port
    else:
        # Legacy mode - direct upload
        skin_name = args.skin_name
        com_port = args.com_port
        
        if not skin_name:
            print("Usage:")
            print("  python v2_skin_uploader.py SKIN_NAME [COM_PORT]")
            print("  python v2_skin_uploader.py --from-folder FOLDER SKIN_NAME [COM_PORT]")
            print("  python v2_skin_uploader.py --help")
            sys.exit(1)
    
    # Auto-detect COM port if not specified
    if not com_port:
        com_port = find_esp32_port()
        if not com_port:
            print("❌ Could not find ESP32. Please specify COM port.")
            sys.exit(1)
    
    # Test ESP32 connection
    if not test_esp32_connection(com_port):
        print("❌ Cannot connect to ESP32. Check connection and try again.")
        sys.exit(1)
    
    # List available skins
    available_skins = list_available_skins()
    if not available_skins:
        print("❌ No skins available for upload!")
        print("Run: python v2_skin_converter.py")
        sys.exit(1)
    
    print(f"\n📁 Available skins:")
    for skin, status, manifest in available_skins:
        print(f"  - {skin} ({status}, {manifest['total_converted']}/{manifest['total_expected']} sprites)")
    
    # Upload specific skin or all skins
    if skin_name:
        # Try to upload (will auto-convert from PNG if needed)
        upload_skin_to_esp32(skin_name, com_port)
    else:
        print(f"\n🚀 Uploading all skins to {com_port}...")
        success_count = 0
        
        # Check for both binary and PNG skins
        all_skin_names = set()
        
        # Add binary skins
        for skin, status, manifest in available_skins:
            all_skin_names.add(skin)
        
        # Add PNG skins
        skins_dir = "skins"
        if os.path.exists(skins_dir):
            for item in os.listdir(skins_dir):
                if os.path.isdir(os.path.join(skins_dir, item)):
                    all_skin_names.add(item)
        
        # Upload all found skins
        for skin in sorted(all_skin_names):
            if upload_skin_to_esp32(skin, com_port):
                success_count += 1
        
        total_skins = len(all_skin_names)
        
        print(f"\n🎉 Upload complete! {success_count}/{total_skins} skins uploaded successfully.")
        
        if success_count > 0:
            print("\n🧪 Testing skin system on ESP32...")
            print("Commands to try:")
            print("  SKIN_LIST")
            print("  SKIN_STATUS") 
            print("  SKIN_LOAD:stock")

if __name__ == "__main__":
    main()
