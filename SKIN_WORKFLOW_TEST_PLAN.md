# 🎯 Complete Skin Upload & Application Workflow Test Plan

## **Overview**
This document outlines the step-by-step testing process to ensure uploaded skins can be properly detected, selected, and displayed on the ESP32.

## **Pipeline Steps to Verify**

### **1. Upload Verification** ✅ 
- [x] Upload completes successfully 
- [x] Files are created with BCAT headers
- [x] Files are stored in correct paths: `/skins/skin2/sprites/category_filename.bin`

### **2. Detection Verification** 🔧
- [ ] ESP32 SKIN_LIST command finds uploaded skins
- [ ] Electron populates uploaded skins dropdown
- [ ] Debug output shows correct file detection

### **3. Selection Verification** 🔧  
- [ ] User can select uploaded skin from dropdown
- [ ] "Apply Skin" button works for uploaded skins
- [ ] Electron sends correct SKIN_LOAD command

### **4. Loading Verification** 🔧
- [ ] ESP32 receives SKIN_LOAD command
- [ ] v2_load_skin successfully loads all 15 sprites
- [ ] Sprite manager updates to use new sprites

### **5. Display Verification** 🔧
- [ ] ESP32 visually displays uploaded skin sprites
- [ ] Cat animations use uploaded sprites instead of stock ones
- [ ] Skin persists through ESP32 restart

## **Debug Commands Added**

### **ESP32 Debug Commands**
```
SKIN_LIST              - List uploaded skins  
DEBUG_FILES:/skins     - Show filesystem contents
SKIN_STATUS            - Show current skin status
SKIN_LOAD:skin2        - Load specific skin
```

### **Expected Responses**
```
🔧 DEBUG: simple_transfer_list_skins() called
🔧 DEBUG: /skins directory opened successfully  
SKIN_LIST_START
🔧 DEBUG: Found directory: 'skin2'
🔧 DEBUG: Sprites directory exists! Adding skin: skin2
SKIN_AVAILABLE:skin2
SKIN_LIST_END

🔧 DEBUG: SKIN_LOAD command for: 'skin2'
🔧 DEBUG: simple_transfer_load_skin called for: 'skin2'
🔧 DEBUG: Calling v2_load_skin...
✅ v2_load_skin successful for: skin2
✅ SKIN_LOADED:skin2
```

## **Test Procedure**

### **Step 1: Flash Updated Firmware**
1. Upload the updated ESP32 firmware with debug output
2. Connect to ESP32 in Electron
3. Verify basic connectivity

### **Step 2: Test File Detection**
1. Send `DEBUG_FILES:/skins` command  
2. Verify uploaded files exist:
   - `/skins/skin2/sprites/body_standardbody1.bin` (12304 bytes)
   - `/skins/skin2/sprites/face_stock_face.bin` (12304 bytes)
   - All 15 sprite files present
3. Send `SKIN_LIST` command
4. Verify response contains `SKIN_AVAILABLE:skin2`

### **Step 3: Test Electron Detection**
1. Click "Refresh List" in Uploaded Skins section
2. Verify console shows "Found uploaded skins: [...]"
3. Verify skin2 appears in dropdown

### **Step 4: Test Skin Application**
1. Select "skin2" from dropdown
2. Click "Apply Skin"  
3. Verify console shows "✅ Successfully applied skin: skin2"
4. Check ESP32 serial output for skin loading debug messages

### **Step 5: Test Visual Confirmation**
1. Check ESP32 display for new cat sprites
2. Test typing to verify animations use uploaded sprites
3. Verify skin persists after ESP32 restart

## **Troubleshooting**

### **If skin not detected:**
- Check `DEBUG_FILES:/skins` output
- Verify `/sprites` subdirectory exists
- Check file sizes (should be 12304 bytes each)

### **If skin loading fails:**
- Check v2_load_skin debug output
- Verify BCAT header format
- Check sprite file naming convention

### **If display doesn't change:**
- Verify sprite_manager_init() was called
- Check v2_sprite_mgr.using_dynamic_skin status
- Test with SKIN_STATUS command

## **Success Criteria**

✅ **Complete Success**: Uploaded skin appears in dropdown AND displays correctly on ESP32  
⚠️ **Partial Success**: Skin detected but loading/display issues  
❌ **Failure**: Skin not detected or major errors  

## **Expected Timeline**
- Firmware flash: 2 minutes
- Detection testing: 5 minutes  
- Application testing: 5 minutes
- Visual verification: 3 minutes
- **Total: ~15 minutes**
