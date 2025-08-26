#!/usr/bin/env python3
"""
ESP32 Skin Uploader Script
Converts PNG sprites to LVGL binary format and uploads to ESP32 via serial

Usage:
  python v2_skin_uploader.py <skin_folder_or_zip> <com_port> [options]

Example:
  python v2_skin_uploader.py skins/myskin COM3
  python v2_skin_uploader.py skins/myskin.zip COM5 --progress
"""

import os
import sys
import time
import json
import serial
import base64
import zipfile
import hashlib
import argparse
from pathlib import Path
from PIL import Image
import struct

class LVGLConverter:
    """Convert PNG images to LVGL RGB565A8 binary format"""
    
    @staticmethod
    def png_to_rgb565a8(png_path, target_size=(64, 64)):
        """
        Convert PNG to LVGL RGB565A8 format
        Returns: bytes data ready for LVGL
        """
        try:
            # Open and resize image
            img = Image.open(png_path).convert('RGBA')
            if img.size != target_size:
                img = img.resize(target_size, Image.Resampling.LANCZOS)
            
            # Convert to RGB565A8 format (3 bytes per pixel)
            data = bytearray()
            
            for y in range(target_size[1]):
                for x in range(target_size[0]):
                    r, g, b, a = img.getpixel((x, y))
                    
                    # Convert to RGB565 (16-bit)
                    r5 = (r >> 3) & 0x1F
                    g6 = (g >> 2) & 0x3F  
                    b5 = (b >> 3) & 0x1F
                    rgb565 = (r5 << 11) | (g6 << 5) | b5
                    
                    # Store as little-endian RGB565 + Alpha
                    data.append(rgb565 & 0xFF)        # Low byte
                    data.append((rgb565 >> 8) & 0xFF) # High byte
                    data.append(a & 0xFF)             # Alpha byte
            
            return bytes(data)
            
        except Exception as e:
            raise Exception(f"Failed to convert {png_path}: {e}")

    @staticmethod
    def create_lvgl_header(width, height, data_size):
        """Create LVGL image descriptor header"""
        # LV_IMG_CF_RGB565A8 = 21
        header = struct.pack('<IIHH', 21, 0, width, height)
        return header

class ESP32Uploader:
    """Handle serial communication with ESP32 for file uploads"""
    
    def __init__(self, port, baudrate=115200, timeout=10):
        self.port = port
        self.baudrate = baudrate
        self.timeout = timeout
        self.serial = None
        self.upload_timeout = 30  # 30 seconds per file
        
    def connect(self):
        """Connect to ESP32"""
        try:
            self.serial = serial.Serial(
                port=self.port,
                baudrate=self.baudrate,
                timeout=self.timeout,
                write_timeout=self.timeout
            )
            
            # Wait for ESP32 to initialize
            time.sleep(2)
            
            # Test connection with PING
            self.send_command("PING")
            print(f"✅ Connected to ESP32 on {self.port}")
            return True
            
        except Exception as e:
            print(f"❌ Failed to connect to ESP32: {e}")
            return False
    
    def disconnect(self):
        """Disconnect from ESP32"""
        if self.serial and self.serial.is_open:
            self.serial.close()
            print("🔌 Disconnected from ESP32")
    
    def send_command(self, command):
        """Send command to ESP32 and read response"""
        if not self.serial or not self.serial.is_open:
            raise Exception("Not connected to ESP32")
        
        try:
            # Send command with newline
            full_command = f"{command}\n"
            self.serial.write(full_command.encode('utf-8'))
            self.serial.flush()
            
            # Read response (non-blocking)
            time.sleep(0.1)
            if self.serial.in_waiting > 0:
                response = self.serial.readline().decode('utf-8').strip()
                return response
            return ""
            
        except Exception as e:
            raise Exception(f"Command failed: {e}")
    
    def wait_for_response(self, expected_prefix, timeout_sec=10):
        """Wait for specific response from ESP32"""
        start_time = time.time()
        
        while time.time() - start_time < timeout_sec:
            if self.serial.in_waiting > 0:
                response = self.serial.readline().decode('utf-8').strip()
                if response.startswith(expected_prefix):
                    return response
                elif response.startswith("ERROR:"):
                    raise Exception(f"ESP32 Error: {response}")
            time.sleep(0.1)
        
        raise Exception(f"Timeout waiting for response: {expected_prefix}")
    
    def upload_file_chunked(self, filename, file_data, progress_callback=None):
        """Upload file to ESP32 in chunks with proper Base64 alignment"""
        file_size = len(file_data)
        chunk_size = 300  # Multiple of 3 to ensure Base64 alignment (300 bytes → 400 chars)
        total_chunks = (file_size + chunk_size - 1) // chunk_size
        
        print(f"📤 Uploading {filename} ({file_size} bytes in {total_chunks} chunks)")
        print(f"🔧 DEBUG: Using chunk size {chunk_size} bytes for proper Base64 alignment")
        
        # Start file upload
        start_cmd = f"SKIN_FILE_START:{filename}:{file_size}"
        self.send_command(start_cmd)
        self.wait_for_response(f"FILE_READY:{filename}")
        
        # Send chunks
        bytes_sent = 0
        for chunk_num in range(total_chunks):
            start_pos = chunk_num * chunk_size
            end_pos = min(start_pos + chunk_size, file_size)
            chunk_data = file_data[start_pos:end_pos]
            
            # Encode chunk as base64
            encoded_chunk = base64.b64encode(chunk_data).decode('ascii')
            
            # Validate Base64 alignment
            if len(encoded_chunk) % 4 != 0:
                raise Exception(f"Base64 alignment error: {len(encoded_chunk)} chars (expected multiple of 4)")
            
            # Log telemetry for first 3 chunks to verify alignment
            if chunk_num < 3:
                print(f"🔧 TELEMETRY: Chunk {chunk_num}: {len(chunk_data)} bytes → {len(encoded_chunk)} chars base64 ({'VALID' if len(encoded_chunk) % 4 == 0 else 'INVALID'})")
            
            # Send chunk
            data_cmd = f"SKIN_FILE_DATA:{encoded_chunk}"
            self.send_command(data_cmd)
            
            # Wait for acknowledgment
            bytes_sent += len(chunk_data)
            ack_response = self.wait_for_response(f"FILE_ACK:")
            
            # Progress callback
            if progress_callback:
                progress = (chunk_num + 1) / total_chunks * 100
                progress_callback(progress, f"Uploaded {bytes_sent}/{file_size} bytes")
            
            # Small delay to prevent ESP32 overload
            time.sleep(0.01)
        
        # Calculate checksum and end file
        checksum = hashlib.md5(file_data).hexdigest()[:8]
        end_cmd = f"SKIN_FILE_END:{filename}:{checksum}"
        self.send_command(end_cmd)
        self.wait_for_response(f"FILE_COMPLETE:{filename}")
        
        print(f"✅ File {filename} uploaded successfully")

class SkinUploader:
    """Main skin upload orchestrator"""
    
    def __init__(self, port, progress_callback=None):
        self.converter = LVGLConverter()
        self.uploader = ESP32Uploader(port)
        self.progress_callback = progress_callback
        
        # Required sprite files (15 total as per plan)
        self.required_sprites = {
            'body': ['standardbody1', 'bodyeartwitch'],
            'face': ['stock_face', 'happy_face', 'blink_face', 'sleepy_face'],
            'paws': ['leftpawdown', 'rightpawdown', 'twopawsup'],
            'effects': ['left_click_effect', 'right_click_effect', 'sleepy1', 'sleepy2', 'sleepy3'],
            'table': ['table1']
        }
    
    def extract_skin_from_zip(self, zip_path, extract_to):
        """Extract skin ZIP file to temporary directory"""
        try:
            with zipfile.ZipFile(zip_path, 'r') as zip_ref:
                zip_ref.extractall(extract_to)
            
            # Find the skin folder (should contain body/, face/, etc.)
            skin_folder = None
            for item in os.listdir(extract_to):
                item_path = os.path.join(extract_to, item)
                if os.path.isdir(item_path):
                    # Check if this folder contains skin structure
                    subdirs = [d for d in os.listdir(item_path) 
                              if os.path.isdir(os.path.join(item_path, d))]
                    if any(d in ['body', 'face', 'paws', 'effects', 'table'] for d in subdirs):
                        skin_folder = item_path
                        break
            
            if not skin_folder:
                skin_folder = extract_to
            
            return skin_folder
            
        except Exception as e:
            raise Exception(f"Failed to extract ZIP: {e}")
    
    def validate_skin_structure(self, skin_folder):
        """Validate that skin folder contains required sprites"""
        missing_sprites = []
        
        for category, sprites in self.required_sprites.items():
            category_path = os.path.join(skin_folder, category)
            if not os.path.exists(category_path):
                missing_sprites.extend([f"{category}/{sprite}.png" for sprite in sprites])
                continue
            
            for sprite in sprites:
                png_file = os.path.join(category_path, f"{sprite}.png")
                if not os.path.exists(png_file):
                    missing_sprites.append(f"{category}/{sprite}.png")
        
        if missing_sprites:
            raise Exception(f"Missing required sprites: {', '.join(missing_sprites)}")
        
        print(f"✅ Skin structure validated - all {sum(len(s) for s in self.required_sprites.values())} sprites found")
    
    def convert_skin_to_binary(self, skin_folder, skin_name):
        """Convert all PNG sprites to LVGL binary format"""
        converted_files = {}
        total_sprites = sum(len(sprites) for sprites in self.required_sprites.values())
        current_sprite = 0
        
        print(f"🔄 Converting {total_sprites} PNG sprites to LVGL binary format...")
        
        for category, sprites in self.required_sprites.items():
            for sprite in sprites:
                current_sprite += 1
                
                # Progress callback
                if self.progress_callback:
                    progress = current_sprite / total_sprites * 30  # 30% of total progress
                    self.progress_callback(progress, f"Converting {category}/{sprite}.png")
                
                # Convert PNG to binary
                png_path = os.path.join(skin_folder, category, f"{sprite}.png")
                binary_data = self.converter.png_to_rgb565a8(png_path)
                
                # Store with filename used by ESP32
                binary_filename = f"{category}_{sprite}.bin"
                converted_files[binary_filename] = binary_data
                
                print(f"  ✅ {sprite}.png → {binary_filename} ({len(binary_data)} bytes)")
        
        print(f"✅ All sprites converted successfully")
        return converted_files
    
    def upload_skin_to_esp32(self, converted_files, skin_name):
        """Upload converted skin files to ESP32"""
        try:
            # Connect to ESP32
            if not self.uploader.connect():
                raise Exception("Failed to connect to ESP32")
            
            # Start skin upload session
            total_files = len(converted_files)
            start_cmd = f"SKIN_UPLOAD_START:{skin_name}:{total_files}"
            self.uploader.send_command(start_cmd)
            self.uploader.wait_for_response(f"READY:{skin_name}")
            
            print(f"🚀 Starting upload of {total_files} files for skin '{skin_name}'")
            
            # Upload each file
            files_uploaded = 0
            for filename, file_data in converted_files.items():
                files_uploaded += 1
                
                # Progress callback
                if self.progress_callback:
                    base_progress = 30  # 30% for conversion
                    upload_progress = (files_uploaded / total_files) * 60  # 60% for upload
                    total_progress = base_progress + upload_progress
                    self.progress_callback(total_progress, f"Uploading {filename}")
                
                # Upload file with progress tracking
                def file_progress(progress, message):
                    if self.progress_callback:
                        # Adjust progress to fit within current file's portion
                        adjusted_progress = base_progress + ((files_uploaded - 1) / total_files) * 60 + (progress / 100) * (60 / total_files)
                        self.progress_callback(adjusted_progress, message)
                
                self.uploader.upload_file_chunked(filename, file_data, file_progress)
            
            # Complete upload session
            complete_cmd = f"SKIN_UPLOAD_COMPLETE:{skin_name}"
            self.uploader.send_command(complete_cmd)
            self.uploader.wait_for_response(f"UPLOAD_COMPLETE:{skin_name}")
            
            print(f"🎉 Skin '{skin_name}' uploaded successfully!")
            
            # Final progress callback
            if self.progress_callback:
                self.progress_callback(100, f"Skin '{skin_name}' uploaded successfully!")
            
        finally:
            self.uploader.disconnect()
    
    def upload_skin(self, skin_source, skin_name):
        """Complete skin upload workflow"""
        import tempfile
        import shutil
        
        temp_dir = None
        try:
            # Handle ZIP file or directory
            if skin_source.endswith('.zip'):
                temp_dir = tempfile.mkdtemp()
                skin_folder = self.extract_skin_from_zip(skin_source, temp_dir)
                print(f"📦 Extracted ZIP to: {skin_folder}")
            else:
                skin_folder = skin_source
            
            # Validate skin structure
            self.validate_skin_structure(skin_folder)
            
            # Convert PNGs to binary
            converted_files = self.convert_skin_to_binary(skin_folder, skin_name)
            
            # Upload to ESP32
            self.upload_skin_to_esp32(converted_files, skin_name)
            
            return True
            
        except Exception as e:
            print(f"❌ Upload failed: {e}")
            if self.progress_callback:
                self.progress_callback(0, f"Upload failed: {e}")
            return False
            
        finally:
            # Cleanup temporary directory
            if temp_dir and os.path.exists(temp_dir):
                shutil.rmtree(temp_dir)

def main():
    parser = argparse.ArgumentParser(description='Upload custom skins to ESP32 Bongo Cat device')
    parser.add_argument('skin_source', help='Path to skin folder or ZIP file')
    parser.add_argument('com_port', help='COM port for ESP32 (e.g., COM3, /dev/ttyUSB0)')
    parser.add_argument('--skin-name', help='Name for the skin (default: derived from folder name)')
    parser.add_argument('--progress', action='store_true', help='Show detailed progress')
    parser.add_argument('--validate-only', action='store_true', help='Only validate skin structure, do not upload')
    
    args = parser.parse_args()
    
    # Determine skin name
    skin_name = args.skin_name
    if not skin_name:
        skin_name = Path(args.skin_source).stem
    
    print(f"🐱 ESP32 Bongo Cat Skin Uploader")
    print(f"Source: {args.skin_source}")
    print(f"Skin Name: {skin_name}")
    print(f"COM Port: {args.com_port}")
    print("-" * 50)
    
    # Progress callback
    def progress_callback(progress, message):
        if args.progress:
            print(f"[{progress:5.1f}%] {message}")
    
    # Create uploader
    uploader = SkinUploader(args.com_port, progress_callback if args.progress else None)
    
    try:
        if args.validate_only:
            # Just validate structure
            if args.skin_source.endswith('.zip'):
                import tempfile
                temp_dir = tempfile.mkdtemp()
                skin_folder = uploader.extract_skin_from_zip(args.skin_source, temp_dir)
            else:
                skin_folder = args.skin_source
            
            uploader.validate_skin_structure(skin_folder)
            print("✅ Skin validation successful!")
            
        else:
            # Full upload
            success = uploader.upload_skin(args.skin_source, skin_name)
            if success:
                print("\n🎉 Upload completed successfully!")
                print(f"You can now select '{skin_name}' in the Electron app")
                sys.exit(0)
            else:
                print("\n❌ Upload failed!")
                sys.exit(1)
                
    except KeyboardInterrupt:
        print("\n⚠️ Upload cancelled by user")
        sys.exit(1)
    except Exception as e:
        print(f"\n❌ Error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
