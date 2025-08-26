# 🔧 Broken Skin Report: "Scattered Dots" Issue Analysis

## **Executive Summary**

The skin upload pipeline is functionally working (upload → detection → selection) but uploaded skins display as "scattered dots" instead of proper cat sprites. This report provides a comprehensive technical analysis of the implementation, comparison with working stock skins, and root cause investigation.

---

## **1. Implementation Overview**

### **Complete Upload Pipeline Implemented**

#### **Phase 1: Python Converter (`skin_converter_gui.py`)**
- ✅ **ZIP Processing**: Extracts PNG files from user ZIP packages
- ✅ **Format Conversion**: Converts PNG to RGB565A8 binary format (3 bytes per pixel)
- ✅ **Data Chunking**: Splits 12,288-byte sprite data into 75-byte chunks
- ✅ **Base64 Encoding**: Encodes chunks for serial transmission
- ✅ **JSON Output**: Creates transfer-ready JSON with metadata

**Key Technical Details:**
```python
def png_to_rgb565a8(png_path):
    # Converts PNG → RGB565 (16-bit) + Alpha (8-bit) = 3 bytes per pixel
    # 64x64 pixels × 3 bytes = 12,288 bytes per sprite
```

#### **Phase 2: Electron Transfer (`bongo-cat-electron/main.js`)**
- ✅ **JSON Loading**: Loads pre-processed skin data from Python
- ✅ **Serial Protocol**: Implements chunked transfer protocol
- ✅ **Response Waiting**: Waits for ESP32 ACK responses between chunks
- ✅ **Progress Tracking**: Real-time upload progress feedback

**Transfer Protocol:**
```
UPLOAD_START:skin2:163  → SESSION_READY:skin2
FILE_START:body_standardbody1.bin:12288  → READY:body_standardbody1.bin
CHUNK:1:AAAA...base64...  → ACK:1
[repeat for 163 chunks...]
FILE_END:body_standardbody1.bin  → COMPLETE:body_standardbody1.bin
[repeat for all 15 sprite files...]
UPLOAD_END:skin2  → SESSION_COMPLETE:skin2
```

#### **Phase 3: ESP32 Storage (`bongo_cat_V2.ino`)**
- ✅ **Directory Creation**: Creates `/skins/skin2/sprites/` structure
- ✅ **BCAT Header Writing**: Adds 16-byte header to each sprite file
- ✅ **Base64 Decoding**: Decodes chunks back to binary data
- ✅ **File Assembly**: Writes complete 12,304-byte sprite files

**File Structure Created:**
```
/skins/skin2/sprites/
├── body_standardbody1.bin      (12,304 bytes)
├── body_bodyeartwitch.bin      (12,304 bytes)  
├── face_stock_face.bin         (12,304 bytes)
├── face_happy_face.bin         (12,304 bytes)
├── face_blink_face.bin         (12,304 bytes)
├── face_sleepy_face.bin        (12,304 bytes)
├── paws_leftpawdown.bin        (12,304 bytes)
├── paws_rightpawdown.bin       (12,304 bytes)
├── paws_twopawsup.bin          (12,304 bytes)
├── effects_left_click_effect.bin    (12,304 bytes)
├── effects_right_click_effect.bin   (12,304 bytes)
├── effects_sleepy1.bin         (12,304 bytes)
├── effects_sleepy2.bin         (12,304 bytes)
├── effects_sleepy3.bin         (12,304 bytes)
└── table_table1.bin            (12,304 bytes)
```

---

## **2. Stock Skin Reference Analysis**

### **How Stock Skin Works**

#### **Stock Skin Structure**
```
data/stock/
├── body/
│   ├── standardbody1.bin
│   └── bodyeartwitch.bin
├── face/
│   ├── stock_face.bin
│   ├── happy_face.bin
│   ├── blink_face.bin
│   └── sleepy_face.bin
├── paws/
│   ├── leftpawdown.bin
│   ├── rightpawdown.bin
│   └── twopawsup.bin
├── effects/
│   ├── left_click_effect.bin
│   ├── right_click_effect.bin
│   ├── sleepy1.bin
│   ├── sleepy2.bin
│   └── sleepy3.bin
├── table/
│   └── table1.bin
└── manifest.json
```

#### **Stock Loading Mechanism**
From `v2_sprite_loader.cpp`:
```cpp
// Stock skin loading path  
"/skins/stock/body/standardbody1.bin"
"/skins/stock/face/stock_face.bin"
// etc...

// Uploaded skin loading path
"/skins/skin2/sprites/body_standardbody1.bin"  
"/skins/skin2/sprites/face_stock_face.bin"
// etc...
```

#### **BCAT Header Structure**
```cpp
typedef struct {
    char signature[4];    // "BCAT"
    uint16_t width;       // 64
    uint16_t height;      // 64  
    uint16_t format;      // LV_IMG_CF_RGB565A8 (5)
    uint32_t data_size;   // 12288 (64*64*3 bytes)
    uint16_t reserved;    // 0 (padding)
} __attribute__((packed)) bcat_header_t;  // Total: 16 bytes
```

#### **Expected File Format**
- **Total Size**: 12,304 bytes (16-byte BCAT header + 12,288-byte sprite data)
- **Format**: RGB565A8 (RGB565 16-bit + Alpha 8-bit = 3 bytes per pixel)
- **Dimensions**: 64×64 pixels
- **Data Layout**: Sequential RGB565A8 pixel data after header

---

## **3. Current Issue: "Scattered Dots" Analysis**

### **Symptom Description**
- ✅ **Upload succeeds**: All 15 files transferred successfully  
- ✅ **Detection works**: Electron shows "skin2" in dropdown
- ✅ **Selection works**: Can select and apply "skin2"
- ✅ **Loading reports success**: ESP32 logs "✅ Successfully loaded skin 'skin2' (15/15 sprites)"
- ❌ **Display shows scattered dots**: Instead of cat sprites, random colored pixels appear

### **Technical Implications**
"Scattered dots" typically indicates:

1. **Data Corruption**: Sprite data is garbled during transfer/storage
2. **Format Mismatch**: RGB565A8 conversion is incorrect  
3. **Header Issues**: BCAT header has wrong values
4. **Memory Alignment**: Data not properly aligned in memory
5. **Pixel Order**: RGB/BGR byte order mismatch

### **Debug Evidence Needed**
From terminal output, we can see:
```
ESP32 Response: ✅ Transfer session completed for skin: skin2
ESP32 Response: ✅ v2_load_skin successful for: skin2  
ESP32 Response: ✅ SKIN_LOADED:skin2
```

This indicates:
- ✅ **File transfer**: Completed without errors
- ✅ **File loading**: v2_load_skin() succeeded  
- ✅ **Sprite manager**: Reported 15/15 sprites loaded
- ❌ **Visual output**: Sprites display incorrectly

---

## **4. Technical Investigation Plan**

### **Hypothesis 1: Python RGB565A8 Conversion Issue** 
**Problem**: PNG to RGB565A8 conversion produces wrong pixel format
**Evidence Needed**: 
- Compare Python converter output with working stock sprite
- Verify RGB565 encoding (5-6-5 bit layout)
- Check alpha channel handling (transparency)

**Debug Commands:**
```python
# Check converter output
python skin_converter_gui.py --debug-conversion
```

### **Hypothesis 2: BCAT Header Mismatch**
**Problem**: ESP32 writes wrong BCAT header values
**Evidence Needed**:
- Examine actual BCAT headers in uploaded files
- Compare with stock skin BCAT headers
- Verify width/height/format/data_size values

**Debug Commands:**
```
DEBUG_SPRITE:/skins/skin2/sprites/body_standardbody1.bin
DEBUG_SPRITE:/skins/stock/body/standardbody1.bin  
```

### **Hypothesis 3: File Assembly Corruption**
**Problem**: Base64 decoding or file writing corrupts data
**Evidence Needed**:
- Check if all 75-byte chunks decoded correctly  
- Verify file sizes are exactly 12,304 bytes
- Compare file contents with original PNG conversion

**Debug Commands:**
```
DEBUG_FILES:/skins/skin2/sprites
```

### **Hypothesis 4: Sprite Loading Memory Issues**
**Problem**: v2_load_sprite_from_file() loads corrupted data into memory
**Evidence Needed**:
- Check sprite validation logic
- Verify LVGL image descriptor creation
- Test memory alignment issues

---

## **5. Immediate Action Items**

### **Step 1: Examine Uploaded Files** 🔧
```bash
# Flash updated firmware with DEBUG_SPRITE command
# Send via Electron terminal:
DEBUG_FILES:/skins/skin2/sprites
DEBUG_SPRITE:/skins/skin2/sprites/body_standardbody1.bin
```

### **Step 2: Compare with Stock Files** 🔧
```bash
# Examine stock skin format for comparison:
DEBUG_SPRITE:/skins/stock/body/standardbody1.bin
```

### **Step 3: Test Python Converter** 🔧
```python
# Verify RGB565A8 conversion produces correct output
python test_png_conversion.py
```

### **Step 4: Memory Debugging** 🔧
```bash
# Check ESP32 memory usage and sprite loading
SKIN_STATUS
```

### **Step 5: File Integrity Check** 🔧
- Verify all 15 files are exactly 12,304 bytes
- Check BCAT headers have correct signature ("BCAT")
- Validate format field equals 5 (LV_IMG_CF_RGB565A8)

---

## **6. Expected Resolution Path**

### **Most Likely Fixes**

1. **RGB565A8 Conversion Bug**: Python converter not producing correct pixel format
2. **BCAT Header Values**: Wrong width/height/format in ESP32 header creation  
3. **Byte Order Issues**: RGB vs BGR ordering mismatch
4. **Alpha Channel Problems**: Transparency not handled correctly

### **Success Criteria**
- ✅ Uploaded skin displays proper cat sprites (not dots)
- ✅ All 15 sprites load and display correctly  
- ✅ Animations work with uploaded sprites
- ✅ Visual quality matches stock skin

---

## **7. Technical Specifications**

### **File Format Requirements**
```
BCAT Header (16 bytes):
├── signature: "BCAT" (4 bytes)
├── width: 64 (2 bytes, little-endian)  
├── height: 64 (2 bytes, little-endian)
├── format: 5 (2 bytes, little-endian) [LV_IMG_CF_RGB565A8]
├── data_size: 12288 (4 bytes, little-endian)
└── reserved: 0 (2 bytes)

Sprite Data (12,288 bytes):
└── RGB565A8 pixels: 64×64×3 bytes (RGB565=2 bytes + Alpha=1 byte per pixel)
```

### **Memory Layout**
```
Each pixel (3 bytes):
├── RGB565 (2 bytes): [RRRRR|GGGGGG|BBBBB] 
└── Alpha (1 byte):   [AAAAAAAA]

Total per sprite: 64×64×3 = 12,288 bytes + 16-byte header = 12,304 bytes
```

---

## **Status: Investigation Required** 🔧

The upload pipeline is **functionally complete** but sprite **display is broken**. The "scattered dots" issue requires immediate investigation of:

1. **RGB565A8 conversion accuracy** in Python converter
2. **BCAT header correctness** in ESP32 file creation  
3. **Data integrity** through the transfer pipeline
4. **Sprite loading mechanics** in v2_load_sprite_from_file()

**Next Step**: Flash updated firmware and run debug commands to gather concrete evidence about file formats and data corruption.
