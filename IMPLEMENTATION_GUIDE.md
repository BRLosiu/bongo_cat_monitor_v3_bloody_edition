# 🚀 ZIP Skin Upload Implementation Guide

## 📦 Quick Implementation Steps

### 1. **Install Required Dependencies**
```bash
cd bongo-cat-electron
npm install jszip
```

### 2. **Add Files to Your Electron App**
Copy these files to your Electron project:
- `zip_skin_uploader.js` → `bongo-cat-electron/src/zip_skin_uploader.js`
- `electron_zip_integration.js` → `bongo-cat-electron/renderer/zip_integration.js`

### 3. **Update Your Electron Files**

**main.js** - Add this to your existing IPC handlers:
```javascript
const { dialog } = require('electron');

// Add this IPC handler
ipcMain.handle('upload-zip-skin', async (event) => {
    try {
        const result = await dialog.showOpenDialog({
            title: 'Select Skin ZIP File',
            filters: [
                { name: 'ZIP Files', extensions: ['zip'] },
                { name: 'All Files', extensions: ['*'] }
            ],
            properties: ['openFile']
        });
        
        if (result.canceled || !result.filePaths.length) {
            return { success: false, message: 'No file selected' };
        }
        
        const zipPath = result.filePaths[0];
        const fs = require('fs').promises;
        const zipBuffer = await fs.readFile(zipPath);
        
        return { 
            success: true, 
            fileName: require('path').basename(zipPath),
            data: Array.from(new Uint8Array(zipBuffer))
        };
        
    } catch (error) {
        return { success: false, message: error.message };
    }
});
```

**preload.js** - Add to your existing electronAPI:
```javascript
window.electronAPI = {
    ...window.electronAPI, // Keep existing
    selectZipSkin: () => ipcRenderer.invoke('upload-zip-skin'),
};
```

**renderer/index.html** - Add script imports:
```html
<script src="zip_integration.js"></script>
<script src="../src/zip_skin_uploader.js"></script>
```

### 4. **Update ESP32 Firmware (Optional Enhancement)**

Add to `bongo_cat_V2.ino` - Enhanced skin registry:
```cpp
// Add after existing file upload handlers
} else if (command.startsWith("SKIN_LIST_DYNAMIC")) {
    // List all dynamic skins in /skins directory
    listDynamicSkins();
    
} else if (command.startsWith("SKIN_DELETE:")) {
    String skinName = command.substring(12);
    if (deleteDynamicSkin(skinName)) {
        Serial.println("SKIN_DELETED");
    } else {
        Serial.println("SKIN_DELETE_FAILED");
    }
}

// Add these functions at the end of the file
void listDynamicSkins() {
    if (!LittleFS.begin()) {
        Serial.println("❌ LittleFS mount failed");
        return;
    }
    
    File root = LittleFS.open("/skins");
    if (!root || !root.isDirectory()) {
        Serial.println("SKIN_LIST_START");
        Serial.println("SKIN_LIST_END");
        return;
    }
    
    Serial.println("SKIN_LIST_START");
    
    File file = root.openNextFile();
    while (file) {
        if (file.isDirectory()) {
            String skinName = file.name();
            skinName.replace("/skins/", "");
            
            // Check if manifest exists
            String manifestPath = "/skins/" + skinName + "/manifest.json";
            if (LittleFS.exists(manifestPath)) {
                Serial.println("SKIN:" + skinName);
            }
        }
        file = root.openNextFile();
    }
    
    Serial.println("SKIN_LIST_END");
    root.close();
}

bool deleteDynamicSkin(String skinName) {
    if (skinName.length() == 0 || skinName == "stock") {
        return false; // Protect stock skin
    }
    
    String skinPath = "/skins/" + skinName;
    
    // Recursively delete skin directory
    return deleteDirectory(skinPath);
}

bool deleteDirectory(String path) {
    File dir = LittleFS.open(path);
    if (!dir || !dir.isDirectory()) {
        return false;
    }
    
    // Delete all files in directory
    File file = dir.openNextFile();
    while (file) {
        String filePath = file.path();
        file.close();
        
        if (filePath.endsWith("/")) {
            // Subdirectory - recurse
            deleteDirectory(filePath);
        } else {
            // File - delete
            LittleFS.remove(filePath);
        }
        
        file = dir.openNextFile();
    }
    
    dir.close();
    
    // Delete the directory itself
    return LittleFS.rmdir(path);
}
```

---

## 🎨 Creating ZIP Skin Packages

### **Skin Folder Structure:**
```
MySkinName/
├── skin.json (optional)
├── body/
│   ├── standardbody1.png (64x64, RGBA)
│   └── bodyeartwitch.png (64x64, RGBA)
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

### **skin.json Example:**
```json
{
  "name": "my_awesome_skin",
  "displayName": "My Awesome Skin",
  "version": "1.0.0",
  "author": "YourName",
  "description": "A beautiful custom bongo cat skin"
}
```

### **Creating the ZIP:**
1. Create folder with structure above
2. Add all 15 required PNG files (64x64 pixels)
3. Add optional skin.json
4. ZIP the entire folder
5. Upload via Electron app

---

## 🎯 **Optimal Drawing Colors (RGB565-optimized):**

```
🖤 Outlines:        RGB(  0,  0,  0) #000000
🧡 Body/Paws:       RGB(255,132,  0) #FF8400
🤍 Highlights:      RGB(255,247,231) #FFF7E7
💛 Accent:          RGB(255,231,  0) #FFE700
🖤 Shadows:         RGB( 66, 66, 66) #424242
❤️ Effects:         RGB(255, 66, 66) #FF4242
```

**Drawing Tips:**
- Use exact RGB values above
- No anti-aliasing (sharp edges)
- 64x64 pixels exactly
- PNG with transparency
- Test with small sprites first

---

## 🚀 Testing the System

1. **Create a test ZIP** with your skin
2. **Open Electron app** and connect to ESP32
3. **Click "Select ZIP File"** and choose your skin
4. **Click "Upload Skin"** and watch progress
5. **Apply the skin** using `SKIN_LOAD:your_skin_name`

## 📊 Storage Capacity

- **Embedded skins**: 5-6 maximum (in firmware)
- **Dynamic skins**: 20+ via ZIP upload (LittleFS)
- **Per skin size**: ~180KB (15 sprites)
- **Total capacity**: 25+ skins possible!

This system gives you professional skin management with easy sharing and unlimited customization! 🎉
