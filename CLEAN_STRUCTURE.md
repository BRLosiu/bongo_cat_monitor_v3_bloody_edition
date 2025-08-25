# 🎯 Clean Project Structure

## ✅ **Current Clean Structure**

### **Stock Skin** (Compiled + LittleFS Backup)
- **Source**: Built into firmware as compiled sprites
- **Backup**: `data/stock/` - Binary files for LittleFS upload if needed
- **Usage**: Default skin, always available

### **Skin_1** (Embedded in Firmware)
- **Source PNGs**: `skins/skin_1/` - Original PNG files organized by category
- **Embedded Data**: `embedded_skin_1_sprites.h/cpp` - Converted to C arrays
- **Usage**: `SKIN_LOAD:skin_1` - No LittleFS upload needed

## 🛠️ **Tools Available**

### **For New Skins with Organized Folder Structure**
```bash
python batch_png_to_embedded.py [skin_name]
```
- Converts organized PNG folders directly to embedded C arrays
- Handles folder structure: body/, face/, paws/, effects/, table/
- Generates proper LVGL RGB565A8 format
- No intermediate binary conversion needed

### **For Individual PNG Files**
- Use LVGL online converter: https://lvgl.io/tools/imageconverter
- Use other tools listed in project documentation

## 🎨 **Available Skins**

When you run `SKIN_LIST` command:
```
🎨 Available skins:
   - skin_1 (embedded)
   - stock (compiled fallback)
   Total: 2 skins available
```

## 🚀 **Skin Loading Commands**

- `SKIN_LOAD:skin_1` → Loads embedded skin_1 (fixed, no broken dots)
- `SKIN_LOAD_STOCK` → Loads stock skin (compiled or LittleFS)
- `SKIN_FREE` → Returns to compiled stock sprites
- `SKIN_STATUS` → Shows current skin info

## 📁 **File Organization**

```
bongo_cat_V2/
├── 📄 Core Arduino Files
│   ├── bongo_cat_V2.ino
│   ├── animations_sprites.h
│   ├── v2_sprite_loader.h/cpp
│   ├── embedded_skin_1_sprites.h/cpp
│   └── [other core files]
│
├── 📁 data/stock/                    # Stock skin binaries (LittleFS backup)
│   ├── body/ face/ paws/ effects/ table/
│   └── [15 .bin files total]
│
├── 📁 skins/skin_1/                  # Skin_1 source PNGs
│   ├── body/ face/ paws/ effects/ table/ hat/
│   └── [16 .png files total]
│
└── 📁 tools/
    └── batch_png_to_embedded.py     # Batch converter for organized folders
```

## ✅ **Benefits of This Structure**

1. **No Duplicates**: Each skin has one authoritative source
2. **Embedded Efficiency**: skin_1 is in firmware (no LittleFS needed)
3. **Organized PNGs**: Easy to edit and manage sprite assets
4. **Clean Tools**: Purpose-built batch converter for folder structures
5. **Backward Compatible**: All existing commands still work

## 🔧 **Next Steps for New Skins**

1. Create organized folder: `skins/new_skin/body|face|paws|effects|table/`
2. Add 64x64 PNG files following naming convention
3. Run: `python batch_png_to_embedded.py new_skin`
4. Include generated files in Arduino project
5. Update `v2_sprite_loader.cpp` to support the new skin
