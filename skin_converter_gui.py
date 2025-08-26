#!/usr/bin/env python3
"""
Bongo Cat Skin Converter GUI
Converts ZIP files containing skin sprites to ESP32-ready transfer format

Usage: python skin_converter_gui.py
"""

import os
import sys
import json
import base64
import struct
import zipfile
import tempfile
import shutil
from datetime import datetime
from pathlib import Path
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from PIL import Image

class SkinConverter:
    """Handles PNG to RGB565A8 conversion and chunking"""
    
    # Required sprite structure
    REQUIRED_SPRITES = {
        'body': ['standardbody1', 'bodyeartwitch'],
        'face': ['stock_face', 'happy_face', 'blink_face', 'sleepy_face'],
        'paws': ['leftpawdown', 'rightpawdown', 'twopawsup'],
        'effects': ['left_click_effect', 'right_click_effect', 'sleepy1', 'sleepy2', 'sleepy3'],
        'table': ['table1']
    }
    
    SPRITE_SIZE = (64, 64)
    EXPECTED_BINARY_SIZE = 12288  # 64*64*2 bytes RGB565 + 64*64*1 bytes Alpha (RGB565A8 planar)
    CHUNK_SIZE = 75  # Fits in ESP32 serial buffer
    
    def __init__(self):
        self.total_sprites = sum(len(sprites) for sprites in self.REQUIRED_SPRITES.values())
    
    def validate_zip_structure(self, zip_path):
        """Validate that ZIP contains all required sprites"""
        errors = []
        found_sprites = {category: [] for category in self.REQUIRED_SPRITES.keys()}
        
        try:
            with zipfile.ZipFile(zip_path, 'r') as zip_file:
                file_list = zip_file.namelist()
                
                # Try to find the base path for sprites
                # Look for patterns like: "category/sprite.png" or "folder/category/sprite.png"
                base_path = ""
                possible_paths = [""]  # Start with root
                
                # Look for any category folder to determine base path
                for file_path in file_list:
                    if file_path.endswith('.png'):
                        parts = file_path.split('/')
                        if len(parts) >= 2:  # category/sprite.png
                            category = parts[-2]
                            if category in self.REQUIRED_SPRITES:
                                # Found a category, determine base path
                                if len(parts) == 2:
                                    base_path = ""  # Root level
                                else:
                                    base_path = "/".join(parts[:-2]) + "/"
                                break
                
                # If we found a base path, check if all sprites exist there
                all_found = True
                for category, sprites in self.REQUIRED_SPRITES.items():
                    for sprite in sprites:
                        png_path = f"{base_path}{category}/{sprite}.png"
                        if png_path not in file_list:
                            all_found = False
                            break
                    if not all_found:
                        break
                
                # If not all found with detected base path, try common patterns
                if not all_found:
                    # Try to find skin folder
                    skin_folders = set()
                    for file_path in file_list:
                        if '/' in file_path:
                            first_part = file_path.split('/')[0]
                            if any(f"{first_part}/{cat}/" in file_path for cat in self.REQUIRED_SPRITES.keys()):
                                skin_folders.add(first_part)
                    
                    if skin_folders:
                        base_path = list(skin_folders)[0] + "/"
                
                # Now validate with the determined base path
                for category, sprites in self.REQUIRED_SPRITES.items():
                    for sprite in sprites:
                        png_path = f"{base_path}{category}/{sprite}.png"
                        if png_path not in file_list:
                            errors.append(f"Missing: {png_path}")
                        else:
                            found_sprites[category].append(sprite)
                
                # Store the base path for extraction
                self._detected_base_path = base_path
                
                # Only warn about unexpected files if they're not in ignored patterns
                if len(errors) == 0:  # Only check unexpected files if structure is otherwise valid
                    expected_files = set()
                    for category, sprites in self.REQUIRED_SPRITES.items():
                        for sprite in sprites:
                            expected_files.add(f"{base_path}{category}/{sprite}.png")
                    
                    # Add common allowed patterns
                    allowed_patterns = [
                        base_path.rstrip('/') + '/',  # Base directory
                        '__MACOSX/',  # macOS metadata
                        '.DS_Store',  # macOS metadata
                    ]
                    
                    for file_path in file_list:
                        if file_path not in expected_files and not file_path.endswith('/'):
                            # Check if it matches allowed patterns
                            is_allowed = any(file_path.startswith(pattern) for pattern in allowed_patterns)
                            if not is_allowed:
                                # Only warn, don't error for unexpected files
                                pass  # Removed the error for unexpected files
        
        except zipfile.BadZipFile:
            errors.append("Invalid ZIP file")
        except Exception as e:
            errors.append(f"Error reading ZIP: {str(e)}")
        
        return errors, found_sprites
    
    def png_to_rgb565a8(self, png_path):
        """Convert PNG to LVGL RGB565A8 format (PLANAR: RGB565 plane + Alpha plane)"""
        try:
            # Open and validate image
            img = Image.open(png_path).convert('RGBA')
            
            # Resize to 64x64 if needed
            if img.size != self.SPRITE_SIZE:
                img = img.resize(self.SPRITE_SIZE, Image.Resampling.LANCZOS)
            
            # PLANAR RGB565A8 format: [RGB565 block][Alpha block]
            W, H = self.SPRITE_SIZE[0], self.SPRITE_SIZE[1]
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
            
        except Exception as e:
            raise Exception(f"Failed to convert {png_path}: {str(e)}")
    
    def create_chunks(self, binary_data):
        """Split binary data into 75-byte chunks with Base64 encoding"""
        chunks = []
        
        for i in range(0, len(binary_data), self.CHUNK_SIZE):
            chunk_data = binary_data[i:i + self.CHUNK_SIZE]
            base64_data = base64.b64encode(chunk_data).decode('ascii')
            
            chunks.append({
                'sequence': len(chunks),
                'data': base64_data,
                'size': len(chunk_data)
            })
        
        return chunks
    
    def convert_zip_to_transfer_data(self, zip_path, skin_name, progress_callback=None):
        """Convert entire ZIP to transfer-ready JSON format"""
        
        # Validate ZIP structure first
        errors, found_sprites = self.validate_zip_structure(zip_path)
        if errors:
            raise ValueError(f"ZIP validation failed:\n" + "\n".join(errors))
        
        # Get the detected base path from validation
        base_path = getattr(self, '_detected_base_path', '')
        
        # Extract ZIP to temporary directory
        temp_dir = tempfile.mkdtemp()
        
        try:
            with zipfile.ZipFile(zip_path, 'r') as zip_file:
                zip_file.extractall(temp_dir)
            
            # Convert all sprites
            transfer_files = []
            processed_count = 0
            
            for category, sprites in self.REQUIRED_SPRITES.items():
                for sprite in sprites:
                    if progress_callback:
                        progress = (processed_count / self.total_sprites) * 100
                        progress_callback(progress, f"Converting {category}/{sprite}.png")
                    
                    # Convert PNG to binary using detected base path
                    if base_path:
                        png_path = os.path.join(temp_dir, base_path, category, f"{sprite}.png")
                    else:
                        png_path = os.path.join(temp_dir, category, f"{sprite}.png")
                    
                    binary_data = self.png_to_rgb565a8(png_path)
                    
                    # Validate size
                    if len(binary_data) != self.EXPECTED_BINARY_SIZE:
                        raise ValueError(f"Invalid binary size for {sprite}: {len(binary_data)} bytes (expected {self.EXPECTED_BINARY_SIZE})")
                    
                    # Create chunks
                    chunks = self.create_chunks(binary_data)
                    
                    # Create file entry
                    filename = f"{category}_{sprite}.bin"
                    transfer_files.append({
                        'filename': filename,
                        'category': category,
                        'size': len(binary_data),
                        'chunk_count': len(chunks),
                        'chunks': chunks
                    })
                    
                    processed_count += 1
            
            # Create transfer manifest
            total_chunks = sum(file['chunk_count'] for file in transfer_files)
            
            transfer_data = {
                'skin_name': skin_name,
                'total_files': len(transfer_files),
                'total_chunks': total_chunks,
                'chunk_size': self.CHUNK_SIZE,
                'created': datetime.now().isoformat(),
                'files': transfer_files
            }
            
            if progress_callback:
                progress_callback(100, f"Conversion complete! {self.total_sprites} sprites, {total_chunks} chunks")
            
            return transfer_data
            
        finally:
            # Clean up temporary directory
            shutil.rmtree(temp_dir, ignore_errors=True)

class SkinConverterGUI:
    """GUI application for skin conversion"""
    
    def __init__(self):
        self.converter = SkinConverter()
        self.setup_ui()
    
    def setup_ui(self):
        """Initialize the GUI"""
        self.root = tk.Tk()
        self.root.title("Bongo Cat Skin Converter")
        self.root.geometry("600x500")
        self.root.resizable(True, True)
        
        # Main frame
        main_frame = ttk.Frame(self.root, padding="10")
        main_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        # Configure grid weights
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)
        main_frame.columnconfigure(1, weight=1)
        
        # Title
        title_label = ttk.Label(main_frame, text="Bongo Cat Skin Converter", 
                               font=('Arial', 16, 'bold'))
        title_label.grid(row=0, column=0, columnspan=3, pady=(0, 20))
        
        # File selection
        ttk.Label(main_frame, text="Select Skin ZIP File:").grid(row=1, column=0, sticky=tk.W, pady=5)
        
        self.file_var = tk.StringVar()
        self.file_entry = ttk.Entry(main_frame, textvariable=self.file_var, state='readonly')
        self.file_entry.grid(row=1, column=1, sticky=(tk.W, tk.E), padx=(10, 5), pady=5)
        
        self.browse_btn = ttk.Button(main_frame, text="Browse...", command=self.browse_file)
        self.browse_btn.grid(row=1, column=2, pady=5)
        
        # Skin name
        ttk.Label(main_frame, text="Skin Name:").grid(row=2, column=0, sticky=tk.W, pady=5)
        
        self.skin_name_var = tk.StringVar()
        self.skin_name_entry = ttk.Entry(main_frame, textvariable=self.skin_name_var)
        self.skin_name_entry.grid(row=2, column=1, sticky=(tk.W, tk.E), padx=(10, 5), pady=5)
        
        # Output location
        ttk.Label(main_frame, text="Output Directory:").grid(row=3, column=0, sticky=tk.W, pady=5)
        
        self.output_var = tk.StringVar(value=os.getcwd())
        self.output_entry = ttk.Entry(main_frame, textvariable=self.output_var, state='readonly')
        self.output_entry.grid(row=3, column=1, sticky=(tk.W, tk.E), padx=(10, 5), pady=5)
        
        self.output_btn = ttk.Button(main_frame, text="Choose...", command=self.choose_output)
        self.output_btn.grid(row=3, column=2, pady=5)
        
        # Progress section
        progress_frame = ttk.LabelFrame(main_frame, text="Conversion Progress", padding="10")
        progress_frame.grid(row=4, column=0, columnspan=3, sticky=(tk.W, tk.E), pady=(20, 10))
        progress_frame.columnconfigure(0, weight=1)
        
        self.progress_var = tk.DoubleVar()
        self.progress_bar = ttk.Progressbar(progress_frame, variable=self.progress_var, 
                                          maximum=100, length=400)
        self.progress_bar.grid(row=0, column=0, sticky=(tk.W, tk.E), pady=(0, 5))
        
        self.status_var = tk.StringVar(value="Ready to convert")
        self.status_label = ttk.Label(progress_frame, textvariable=self.status_var)
        self.status_label.grid(row=1, column=0, sticky=tk.W)
        
        # Buttons
        button_frame = ttk.Frame(main_frame)
        button_frame.grid(row=5, column=0, columnspan=3, pady=(10, 0))
        
        self.convert_btn = ttk.Button(button_frame, text="Convert Skin", 
                                    command=self.convert_skin, style='Accent.TButton')
        self.convert_btn.pack(side=tk.LEFT, padx=(0, 10))
        
        self.validate_btn = ttk.Button(button_frame, text="Validate ZIP", 
                                     command=self.validate_zip)
        self.validate_btn.pack(side=tk.LEFT, padx=(0, 10))
        
        self.help_btn = ttk.Button(button_frame, text="Help", command=self.show_help)
        self.help_btn.pack(side=tk.LEFT)
        
        # Info text
        info_frame = ttk.LabelFrame(main_frame, text="Required ZIP Structure", padding="10")
        info_frame.grid(row=6, column=0, columnspan=3, sticky=(tk.W, tk.E, tk.N, tk.S), pady=(10, 0))
        info_frame.columnconfigure(0, weight=1)
        main_frame.rowconfigure(6, weight=1)
        
        info_text = tk.Text(info_frame, height=8, wrap=tk.WORD, state='disabled')
        info_text.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        scrollbar = ttk.Scrollbar(info_frame, orient="vertical", command=info_text.yview)
        scrollbar.grid(row=0, column=1, sticky=(tk.N, tk.S))
        info_text.configure(yscrollcommand=scrollbar.set)
        
        # Add required structure info
        structure_info = """Required ZIP file structure:

skin_name.zip
├── body/
│   ├── standardbody1.png (64x64 pixels)
│   └── bodyeartwitch.png (64x64 pixels)
├── face/
│   ├── stock_face.png
│   ├── happy_face.png
│   ├── blink_face.png
│   └── sleepy_face.png
├── paws/
│   ├── leftpawdown.png
│   ├── rightpawdown.png
│   └── twopawsup.png
├── effects/
│   ├── left_click_effect.png (FAST typing only)
│   ├── right_click_effect.png (FAST typing only)
│   ├── sleepy1.png
│   ├── sleepy2.png
│   └── sleepy3.png
└── table/
    └── table1.png

All PNG files must be 64x64 pixels. Click effects are only used for FAST typing mode."""
        
        info_text.configure(state='normal')
        info_text.insert('1.0', structure_info)
        info_text.configure(state='disabled')
        
        self.info_text = info_text  # Keep reference for updates
    
    def browse_file(self):
        """Open file browser for ZIP selection"""
        filename = filedialog.askopenfilename(
            title="Select Skin ZIP File",
            filetypes=[("ZIP files", "*.zip"), ("All files", "*.*")]
        )
        
        if filename:
            self.file_var.set(filename)
            
            # Auto-generate skin name from filename
            base_name = os.path.splitext(os.path.basename(filename))[0]
            # Clean up name for use as identifier
            clean_name = ''.join(c for c in base_name if c.isalnum() or c in '_-').lower()
            self.skin_name_var.set(clean_name)
    
    def choose_output(self):
        """Choose output directory"""
        directory = filedialog.askdirectory(title="Choose Output Directory")
        if directory:
            self.output_var.set(directory)
    
    def validate_zip(self):
        """Validate ZIP file structure"""
        zip_path = self.file_var.get()
        if not zip_path:
            messagebox.showerror("Error", "Please select a ZIP file first")
            return
        
        if not os.path.exists(zip_path):
            messagebox.showerror("Error", "Selected ZIP file does not exist")
            return
        
        try:
            errors, found_sprites = self.converter.validate_zip_structure(zip_path)
            
            if errors:
                error_msg = "ZIP validation failed:\n\n" + "\n".join(errors)
                messagebox.showerror("Validation Failed", error_msg)
            else:
                success_msg = f"✅ ZIP structure is valid!\n\nFound {self.converter.total_sprites} sprites:\n"
                for category, sprites in found_sprites.items():
                    success_msg += f"  {category}: {len(sprites)} sprites\n"
                messagebox.showinfo("Validation Successful", success_msg)
                
        except Exception as e:
            messagebox.showerror("Validation Error", f"Error validating ZIP: {str(e)}")
    
    def progress_callback(self, progress, message):
        """Update progress bar and status"""
        self.progress_var.set(progress)
        self.status_var.set(message)
        self.root.update_idletasks()
    
    def convert_skin(self):
        """Convert skin to transfer format"""
        zip_path = self.file_var.get()
        skin_name = self.skin_name_var.get().strip()
        output_dir = self.output_var.get()
        
        # Validation
        if not zip_path:
            messagebox.showerror("Error", "Please select a ZIP file")
            return
        
        if not skin_name:
            messagebox.showerror("Error", "Please enter a skin name")
            return
        
        if not skin_name.replace('_', '').replace('-', '').isalnum():
            messagebox.showerror("Error", "Skin name can only contain letters, numbers, hyphens, and underscores")
            return
        
        if not os.path.exists(zip_path):
            messagebox.showerror("Error", "Selected ZIP file does not exist")
            return
        
        if not os.path.exists(output_dir):
            messagebox.showerror("Error", "Output directory does not exist")
            return
        
        # Disable UI during conversion
        self.convert_btn.configure(state='disabled')
        self.validate_btn.configure(state='disabled')
        
        try:
            # Convert skin
            transfer_data = self.converter.convert_zip_to_transfer_data(
                zip_path, skin_name, self.progress_callback
            )
            
            # Save transfer JSON
            output_file = os.path.join(output_dir, f"{skin_name}_transfer.json")
            with open(output_file, 'w') as f:
                json.dump(transfer_data, f, indent=2)
            
            # Show success message
            success_msg = f"""✅ Conversion Successful!

Skin: {skin_name}
Files: {transfer_data['total_files']} sprites
Chunks: {transfer_data['total_chunks']} chunks ({transfer_data['chunk_size']} bytes each)
Output: {output_file}

The transfer file is ready to upload in Electron!"""
            
            messagebox.showinfo("Conversion Complete", success_msg)
            
            # Ask if user wants to open output directory
            if messagebox.askyesno("Open Output?", "Would you like to open the output directory?"):
                if sys.platform == "win32":
                    os.startfile(output_dir)
                elif sys.platform == "darwin":
                    os.system(f"open '{output_dir}'")
                else:
                    os.system(f"xdg-open '{output_dir}'")
            
        except Exception as e:
            messagebox.showerror("Conversion Failed", f"Error during conversion:\n\n{str(e)}")
        
        finally:
            # Re-enable UI
            self.convert_btn.configure(state='normal')
            self.validate_btn.configure(state='normal')
            self.progress_var.set(0)
            self.status_var.set("Ready to convert")
    
    def show_help(self):
        """Show help dialog"""
        help_text = """Bongo Cat Skin Converter Help

This tool converts Bongo Cat skin ZIP files to ESP32-compatible transfer format.

Steps:
1. Create a ZIP file with the required folder structure (see below)
2. Select the ZIP file using the Browse button
3. Enter a skin name (letters, numbers, hyphens, underscores only)
4. Choose output directory
5. Click "Convert Skin"
6. Load the generated JSON file in Electron to upload to ESP32

Important Notes:
• All PNG files must be exactly 64x64 pixels
• Click effects (left_click_effect.png, right_click_effect.png) are only used during FAST typing
• SLOW and NORMAL typing modes do not use click effects
• The tool validates your ZIP structure before conversion
• Generated JSON files contain all data needed for ESP32 upload

For support, check the NEW_UPLOAD_STRATEGY.md documentation."""
        
        messagebox.showinfo("Help", help_text)
    
    def run(self):
        """Start the GUI application"""
        self.root.mainloop()

def main():
    """Main entry point"""
    app = SkinConverterGUI()
    app.run()

if __name__ == "__main__":
    main()
