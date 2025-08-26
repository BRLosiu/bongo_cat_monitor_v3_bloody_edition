# NEW UPLOAD STRATEGY
## Complete Skin Upload System Redesign

---

## 📋 **Executive Summary**

The current Electron-based skin upload system fails due to ESP32 serial buffer limitations (~120 characters) while trying to send 415-character commands. This document outlines a **three-component solution** that separates conversion, transfer, and storage responsibilities for reliable skin uploads.

**New Architecture:**
1. **Python Helper App** - Converts ZIP files to transfer-ready format
2. **Electron Interface** - Handles pre-processed data transfer  
3. **ESP32 Simple Protocol** - Receives small chunks and stores in filesystem

---

## ❌ **Current Problem Analysis**

### **Root Cause: Serial Buffer Limitations**
- **ESP32 Serial Buffer**: ~128 bytes (120 usable characters)
- **Current Commands**: 415 characters (`SKIN_FILE_DATA:` + 400-char Base64)
- **Result**: Command truncation → Base64 corruption → Upload failure

### **Failure Cascade**
1. Command truncated at 120 characters
2. Base64 becomes invalid (105 chars instead of 400)
3. CRC32 validation fails
4. Upload times out and state cleared
5. Retry attempts fail due to cleared state

### **Secondary Issues**
- Complex Base64 chunking logic in Electron
- Heavy processing during real-time transfer
- Difficult debugging and error recovery
- Binary data conversion problems

---

## ✅ **Solution Architecture**

### **Component Separation**
| Component | Responsibility | Input | Output |
|-----------|---------------|-------|--------|
| **Python App** | Convert & Package | ZIP file | Transfer JSON |
| **Electron** | Transfer & UI | Transfer JSON | Serial commands |
| **ESP32** | Receive & Store | Serial chunks | LittleFS files |

### **Data Flow**
```
ZIP File → Python Converter → Transfer JSON → Electron → Small Chunks → ESP32 → LittleFS
```

---

## 🛠️ **Technical Specifications**

### **1. Python Helper App**

#### **Input Format**
- ZIP file with folder structure:
  ```
  skin_name.zip
  ├── body/
  │   ├── standardbody1.png
  │   └── bodyeartwitch.png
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
  │   ├── left_click_effect.png
  │   ├── right_click_effect.png
  │   ├── sleepy1.png
  │   ├── sleepy2.png
  │   └── sleepy3.png
  └── table/
      └── table1.png
  ```

#### **Processing**
1. **Validate Structure** - Ensure all 15 required sprites exist
2. **Convert PNGs** - RGB565A8 format (64x64, 12,288 bytes each)
3. **Create Chunks** - Split into 75-byte pieces (fits ESP32 buffer)
4. **Generate Manifest** - JSON with all transfer data

#### **Output Format (transfer.json)**
```json
{
  "skin_name": "myskin",
  "total_files": 15,
  "total_chunks": 2457,
  "chunk_size": 75,
  "created": "2024-01-01T12:00:00Z",
  "files": [
    {
      "filename": "body_standardbody1.bin",
      "category": "body",
      "size": 12288,
      "chunk_count": 164,
      "chunks": [
        {
          "sequence": 0,
          "data": "base64_data_75_bytes",
          "size": 75
        }
      ]
    }
  ]
}
```

### **2. Electron Modifications**

#### **New UI Elements**
- **File Input**: Load Python-generated JSON
- **Upload Button**: Start transfer process
- **Progress Bar**: Show chunk transfer progress
- **Skin Selector**: Switch between uploaded skins

#### **Transfer Protocol**
```javascript
// Simple chunk-by-chunk transfer
for (const file of transferData.files) {
  await serialManager.sendCommand(`UPLOAD_START:${file.filename}:${file.size}`);
  
  for (const chunk of file.chunks) {
    const command = `CHUNK:${chunk.sequence}:${chunk.data}`;
    await serialManager.sendCommand(command);
    // Wait for ACK
  }
  
  await serialManager.sendCommand(`UPLOAD_END:${file.filename}`);
}
```

#### **Removed Complexity**
- ❌ PNG conversion logic
- ❌ Base64 chunking calculations  
- ❌ Complex CRC32 validation
- ❌ Real-time image processing

### **3. ESP32 Simple Protocol**

#### **Commands**
| Command | Format | Response |
|---------|--------|----------|
| `UPLOAD_START` | `UPLOAD_START:filename:size` | `READY:filename` |
| `CHUNK` | `CHUNK:seq:base64_data` | `ACK:seq` |
| `UPLOAD_END` | `UPLOAD_END:filename` | `COMPLETE:filename` |
| `SKIN_LOAD` | `SKIN_LOAD:skinname` | `LOADED:skinname` |

#### **Buffer Management**
- **Max Command Length**: 100 characters
- **Max Chunk Size**: 75 bytes → 100 chars Base64 → 115 total
- **Buffer Safety**: Well within 120-character limit

#### **File Storage**
```
/skins/skinname/body/standardbody1.bin
/skins/skinname/face/stock_face.bin
...
```

---

## 📋 **Implementation Plan**

### **Phase 1: Python Helper App** ⭐ **START HERE**

#### **Step 1.1: Create GUI Application**
```python
# skin_converter.py
import tkinter as tk
from tkinter import filedialog, ttk
import zipfile
import json
from PIL import Image
```

**Features:**
- File selection dialog for ZIP
- Progress bar during conversion
- Error display and validation
- Output location selection

#### **Step 1.2: PNG to RGB565A8 Converter**
```python
def png_to_rgb565a8(png_path):
    """Convert PNG to LVGL RGB565A8 format"""
    img = Image.open(png_path).convert('RGBA').resize((64, 64))
    data = bytearray()
    
    for y in range(64):
        for x in range(64):
            r, g, b, a = img.getpixel((x, y))
            rgb565 = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
            data.extend(struct.pack('<H', rgb565))  # Little-endian
            data.append(a)
    
    return bytes(data)
```

#### **Step 1.3: Chunking and JSON Generation**
```python
def create_transfer_manifest(skin_name, converted_files):
    """Create transfer JSON with 75-byte chunks"""
    manifest = {
        "skin_name": skin_name,
        "chunk_size": 75,
        "files": []
    }
    
    for filename, binary_data in converted_files.items():
        chunks = []
        for i in range(0, len(binary_data), 75):
            chunk_data = binary_data[i:i+75]
            chunks.append({
                "sequence": len(chunks),
                "data": base64.b64encode(chunk_data).decode(),
                "size": len(chunk_data)
            })
        
        manifest["files"].append({
            "filename": filename,
            "size": len(binary_data),
            "chunk_count": len(chunks),
            "chunks": chunks
        })
    
    return manifest
```

### **Phase 2: Electron Interface Updates**

#### **Step 2.1: New UI Components** 
```html
<!-- In renderer/index.html -->
<div class="upload-section">
  <h3>Skin Upload</h3>
  <input type="file" id="transferFileInput" accept=".json">
  <button id="uploadSkinBtn">Upload Skin</button>
  <div class="progress-container">
    <progress id="uploadProgress" max="100" value="0"></progress>
    <span id="progressText">Ready</span>
  </div>
</div>

<div class="skin-selector">
  <h3>Select Skin</h3>
  <select id="skinSelect">
    <option value="stock">Stock Skin</option>
  </select>
  <button id="applySkinBtn">Apply Skin</button>
</div>
```

#### **Step 2.2: Transfer Logic**
```javascript
// In renderer/app.js
async function uploadSkin() {
  const fileInput = document.getElementById('transferFileInput');
  const transferData = JSON.parse(await fileInput.files[0].text());
  
  let totalChunks = transferData.files.reduce((sum, file) => sum + file.chunk_count, 0);
  let processedChunks = 0;
  
  for (const file of transferData.files) {
    await window.electronAPI.sendCommand(`UPLOAD_START:${file.filename}:${file.size}`);
    
    for (const chunk of file.chunks) {
      const command = `CHUNK:${chunk.sequence}:${chunk.data}`;
      await window.electronAPI.sendCommand(command);
      
      processedChunks++;
      updateProgress((processedChunks / totalChunks) * 100);
    }
    
    await window.electronAPI.sendCommand(`UPLOAD_END:${file.filename}`);
  }
}
```

#### **Step 2.3: Skin Management**
```javascript
// Load available skins from ESP32
async function refreshSkinList() {
  const skins = await window.electronAPI.invoke('list-skins');
  const select = document.getElementById('skinSelect');
  
  select.innerHTML = '<option value="stock">Stock Skin</option>';
  skins.forEach(skin => {
    select.innerHTML += `<option value="${skin}">${skin}</option>`;
  });
}

// Apply selected skin
async function applySkin() {
  const skinName = document.getElementById('skinSelect').value;
  await window.electronAPI.invoke('apply-skin', skinName);
}
```

### **Phase 3: ESP32 Protocol Simplification**

#### **Step 3.1: Simplified Upload Handler**
```cpp
// In bongo_cat_V2.ino
struct simple_upload_state_t {
    fs::File current_file;
    String filename;
    size_t expected_size;
    size_t received_bytes;
    bool active;
} simple_upload;

void handle_upload_commands() {
    if (command.startsWith("UPLOAD_START:")) {
        // Parse: UPLOAD_START:filename:size
        int first_colon = command.indexOf(':', 13);
        String filename = command.substring(13, first_colon);
        size_t size = command.substring(first_colon + 1).toInt();
        
        // Create file in /skins/skinname/ directory
        String full_path = "/skins/" + current_skin_name + "/" + filename;
        simple_upload.current_file = LittleFS.open(full_path, "w");
        simple_upload.filename = filename;
        simple_upload.expected_size = size;
        simple_upload.received_bytes = 0;
        simple_upload.active = true;
        
        Serial.println("READY:" + filename);
        
    } else if (command.startsWith("CHUNK:")) {
        // Parse: CHUNK:seq:base64_data
        int first_colon = command.indexOf(':', 6);
        int seq = command.substring(6, first_colon).toInt();
        String base64_data = command.substring(first_colon + 1);
        
        // Decode and write
        String decoded = base64_decode(base64_data);
        simple_upload.current_file.write((uint8_t*)decoded.c_str(), decoded.length());
        simple_upload.received_bytes += decoded.length();
        
        Serial.println("ACK:" + String(seq));
        
    } else if (command.startsWith("UPLOAD_END:")) {
        simple_upload.current_file.close();
        simple_upload.active = false;
        
        Serial.println("COMPLETE:" + simple_upload.filename);
    }
}
```

#### **Step 3.2: Skin Loading System**
```cpp
void handle_skin_commands() {
    if (command.startsWith("SKIN_LOAD:")) {
        String skin_name = command.substring(10);
        
        if (load_custom_skin(skin_name)) {
            Serial.println("LOADED:" + skin_name);
            current_skin_name = skin_name;
        } else {
            Serial.println("ERROR:SKIN_NOT_FOUND");
        }
    }
}

bool load_custom_skin(String skin_name) {
    // Load sprites from /skins/skinname/ directory
    String base_path = "/skins/" + skin_name + "/";
    
    for (int i = 0; i < 15; i++) {
        String sprite_path = base_path + sprite_filenames[i];
        if (!LittleFS.exists(sprite_path)) {
            return false;
        }
        // Load sprite logic here
    }
    
    return true;
}
```

---

## 📊 **File Format Specifications**

### **Transfer JSON Schema**
```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["skin_name", "total_files", "chunk_size", "files"],
  "properties": {
    "skin_name": {
      "type": "string",
      "pattern": "^[a-zA-Z0-9_-]+$"
    },
    "total_files": {
      "type": "integer",
      "minimum": 15,
      "maximum": 15
    },
    "chunk_size": {
      "type": "integer",
      "const": 75
    },
    "files": {
      "type": "array",
      "minItems": 15,
      "maxItems": 15,
      "items": {
        "type": "object",
        "required": ["filename", "category", "size", "chunks"],
        "properties": {
          "filename": {
            "type": "string",
            "pattern": "^(body|face|paws|effects|table)_[a-zA-Z0-9_]+\\.bin$"
          },
          "category": {
            "type": "string",
            "enum": ["body", "face", "paws", "effects", "table"]
          },
          "size": {
            "type": "integer",
            "const": 12288
          },
          "chunks": {
            "type": "array",
            "items": {
              "type": "object",
              "required": ["sequence", "data", "size"],
              "properties": {
                "sequence": {
                  "type": "integer",
                  "minimum": 0
                },
                "data": {
                  "type": "string",
                  "pattern": "^[A-Za-z0-9+/=]+$"
                },
                "size": {
                  "type": "integer",
                  "minimum": 1,
                  "maximum": 75
                }
              }
            }
          }
        }
      }
    }
  }
}
```

### **Expected File Mapping**
```cpp
// ESP32 sprite mapping
const char* required_files[15] = {
    "body_standardbody1.bin",      // 0: SPRITE_STANDARDBODY1
    "body_bodyeartwitch.bin",      // 1: SPRITE_BODYEARTWITCH  
    "face_stock_face.bin",         // 2: SPRITE_STOCK_FACE
    "face_happy_face.bin",         // 3: SPRITE_HAPPY_FACE
    "face_blink_face.bin",         // 4: SPRITE_BLINK_FACE
    "face_sleepy_face.bin",        // 5: SPRITE_SLEEPY_FACE
    "paws_leftpawdown.bin",        // 6: SPRITE_LEFTPAWDOWN
    "paws_rightpawdown.bin",       // 7: SPRITE_RIGHTPAWDOWN
    "paws_twopawsup.bin",          // 8: SPRITE_TWOPAWSUP
    "effects_left_click_effect.bin",  // 9: SPRITE_LEFT_CLICK_EFFECT
    "effects_right_click_effect.bin", // 10: SPRITE_RIGHT_CLICK_EFFECT
    "effects_sleepy1.bin",         // 11: SPRITE_SLEEPY1
    "effects_sleepy2.bin",         // 12: SPRITE_SLEEPY2
    "effects_sleepy3.bin",         // 13: SPRITE_SLEEPY3
    "table_table1.bin"             // 14: SPRITE_TABLE1
};
```

---

## 🧪 **Testing Strategy**

### **Unit Testing**

#### **Python App Tests**
```python
def test_png_conversion():
    # Test RGB565A8 conversion
    test_png = create_test_64x64_png()
    binary_data = png_to_rgb565a8(test_png)
    assert len(binary_data) == 12288  # 64*64*3
    
def test_chunking():
    # Test 75-byte chunking
    test_data = b'A' * 12288
    chunks = create_chunks(test_data, 75)
    assert len(chunks) == 164  # ceil(12288/75)
    assert all(len(chunk) <= 75 for chunk in chunks)
```

#### **Electron Tests**
```javascript
// Test transfer JSON loading
async function testTransferLoad() {
  const testJSON = createValidTransferJSON();
  const result = await loadTransferData(testJSON);
  assert(result.files.length === 15);
  assert(result.chunk_size === 75);
}
```

### **Integration Testing**

#### **End-to-End Flow**
1. **Create Test ZIP** - Valid skin structure with test PNGs
2. **Convert with Python** - Generate transfer JSON
3. **Load in Electron** - Parse and validate JSON
4. **Upload to ESP32** - Test complete transfer
5. **Verify Storage** - Check LittleFS file creation
6. **Load Skin** - Test skin switching works

#### **Error Scenarios**
- Invalid ZIP structure
- Missing sprites  
- Corrupted PNG files
- Network interruption during upload
- ESP32 storage full
- Invalid transfer JSON

---

## 📈 **Benefits of New Approach**

### **Reliability**
- ✅ **No Serial Buffer Issues** - 75-byte chunks fit comfortably
- ✅ **Simple Protocol** - Easy to debug and recover from errors
- ✅ **Validated Data** - Python ensures format correctness before transfer

### **Maintainability** 
- ✅ **Separated Concerns** - Each component has clear responsibility
- ✅ **Reusable Converter** - Python app can be used independently
- ✅ **Simple Debugging** - Easy to test each phase separately

### **User Experience**
- ✅ **Offline Conversion** - No real-time processing delays
- ✅ **Progress Tracking** - Clear upload progress indication
- ✅ **Error Recovery** - Can retry uploads from JSON file

### **Performance**
- ✅ **No Real-time Processing** - All conversion done upfront
- ✅ **Optimal Chunk Size** - Balances speed and buffer limits
- ✅ **Memory Efficient** - ESP32 processes small chunks

---

## 🎯 **Success Criteria**

### **Phase 1 Complete**
- [ ] Python app converts ZIP to valid transfer JSON
- [ ] All 15 sprites converted to RGB565A8 format
- [ ] JSON validates against schema
- [ ] GUI provides clear feedback and error handling

### **Phase 2 Complete**  
- [ ] Electron loads and validates transfer JSON
- [ ] Upload progress tracked and displayed
- [ ] Simple chunk transfer protocol working
- [ ] Error handling and recovery implemented

### **Phase 3 Complete**
- [ ] ESP32 receives chunks without buffer overflow
- [ ] Files correctly stored in LittleFS structure
- [ ] Skin loading and switching functional
- [ ] Memory management stable

### **System Complete**
- [ ] End-to-end upload working reliably
- [ ] Multiple skins can be uploaded and switched
- [ ] System handles errors gracefully
- [ ] Performance is acceptable (< 2 minutes for full skin)

---

## 🚀 **Next Actions**

### **Immediate (This Session)**
1. **Create Python GUI App** - Start with basic tkinter interface
2. **Implement PNG Converter** - Reuse existing RGB565A8 logic
3. **Add Chunking Logic** - Create 75-byte chunks and JSON output

### **Next Session**
4. **Modify Electron UI** - Add JSON upload and progress tracking
5. **Implement Transfer Protocol** - Simple chunk-by-chunk sending
6. **Update ESP32 Handler** - Replace complex protocol with simple one

### **Testing & Polish**
7. **End-to-End Testing** - Full workflow validation
8. **Error Handling** - Robust error recovery
9. **UI Polish** - Better user experience

---

**Ready to implement! 🎨 Let's build a skin upload system that actually works.** ⚡
