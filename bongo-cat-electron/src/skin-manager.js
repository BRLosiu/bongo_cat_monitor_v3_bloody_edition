const fs = require('fs').promises;
const fsSync = require('fs'); // Add synchronous fs methods
const path = require('path');
const { spawn } = require('child_process');

class SkinManager {
  constructor(eventEmitter) {
    this.eventEmitter = eventEmitter;
    
    // More robust path resolution that works regardless of where Electron is run from
    // The project root should contain both bongo-cat-electron/ and skins/ folders
    this.electronAppDir = path.resolve(__dirname, '..');
    this.projectRoot = path.resolve(this.electronAppDir, '..');
    
    // Try to find the correct skins directory
    this.skinsDir = this.findSkinsDirectory();
    this.dataSkinsDir = path.join(this.projectRoot, 'data', 'skins');
    this.toolsDir = path.join(this.projectRoot, 'tools');
    this.availableSkins = [];
    
    // Debug logging
    console.log('🔍 SkinManager paths:');
    console.log('  Electron app dir:', this.electronAppDir);
    console.log('  Project root:', this.projectRoot);
    console.log('  Skins dir:', this.skinsDir);
    console.log('  Data skins dir:', this.dataSkinsDir);
    console.log('  Tools dir:', this.toolsDir);
  }

  /**
   * Find the skins directory by checking multiple possible locations
   */
  findSkinsDirectory() {
    const possiblePaths = [
      path.join(this.projectRoot, 'skins'),
      path.join(this.electronAppDir, 'skins'),
      path.join(process.cwd(), 'skins'),
      path.join(__dirname, '../../skins'),
      path.join(__dirname, '../../../skins')
    ];
    
    for (const skinPath of possiblePaths) {
      try {
        if (fsSync.existsSync(skinPath)) {
          console.log('✅ Found skins directory at:', skinPath);
          return skinPath;
        }
      } catch (error) {
        // Continue searching
      }
    }
    
    // Default to project root + skins (will be created if needed)
    const defaultPath = path.join(this.projectRoot, 'skins');
    console.log('📁 Using default skins path:', defaultPath);
    return defaultPath;
  }

  /**
   * Scan and discover all available skins
   */
  async discoverSkins() {
    try {
      console.log('🔍 Discovering skins in:', this.skinsDir);
      
      // Check if skins directory exists
      try {
        await fs.access(this.skinsDir);
        console.log('✅ Skins directory found');
      } catch (error) {
        console.log('📁 Skins directory not found at:', this.skinsDir);
        console.log('Error:', error.message);
        
        // Try to find the correct skins directory
        const alternativePaths = [
          path.join(this.projectRoot, '..', 'skins'), // One level up
          path.join(__dirname, '../../..', 'skins'), // Original path
          path.join(process.cwd(), 'skins'), // From current working directory
        ];
        
        for (const altPath of alternativePaths) {
          try {
            await fs.access(altPath);
            console.log('✅ Found skins directory at:', altPath);
            this.skinsDir = altPath;
            break;
          } catch (e) {
            console.log('❌ Not found at:', altPath);
          }
        }
        
        // If still not found, create it
        try {
          await fs.access(this.skinsDir);
        } catch (e) {
          console.log('📁 Creating skins directory at:', this.skinsDir);
          await fs.mkdir(this.skinsDir, { recursive: true });
          return [];
        }
      }

      const entries = await fs.readdir(this.skinsDir, { withFileTypes: true });
      console.log('📁 Directory contents:', entries.map(e => `${e.name} (${e.isDirectory() ? 'dir' : 'file'})`));
      
      const skinFolders = entries.filter(entry => entry.isDirectory());
      console.log('🎨 Found skin folders:', skinFolders.map(f => f.name));
      
      this.availableSkins = [];
      
      for (const folder of skinFolders) {
        console.log(`🔍 Analyzing skin: ${folder.name}`);
        const skinPath = path.join(this.skinsDir, folder.name);
        const skinInfo = await this.analyzeSkin(folder.name, skinPath);
        
        if (skinInfo) {
          console.log(`✅ Added skin: ${skinInfo.displayName} (${skinInfo.status})`);
          this.availableSkins.push(skinInfo);
        } else {
          console.log(`❌ Failed to analyze skin: ${folder.name}`);
        }
      }
      
      // Add default skin (compiled sprites)
      this.availableSkins.unshift({
        name: 'default',
        displayName: 'Default (Compiled)',
        path: null,
        isDefault: true,
        status: 'ready',
        spriteCount: 15,
        lastModified: new Date('2024-01-01'),
        thumbnailPath: null,
        hasPreview: false
      });
      
      console.log(`✅ Found ${this.availableSkins.length} skins (including default)`);
      return this.availableSkins;
      
    } catch (error) {
      console.error('❌ Error discovering skins:', error);
      throw error;
    }
  }

  /**
   * Analyze a single skin folder and extract metadata
   */
  async analyzeSkin(skinName, skinPath) {
    try {
      const categories = ['body', 'face', 'paws', 'effects', 'table'];
      const expectedSprites = {
        'body': ['standardbody1.png', 'bodyeartwitch.png'],
        'face': ['stock_face.png', 'happy_face.png', 'blink_face.png', 'sleepy_face.png'],
        'paws': ['leftpawdown.png', 'rightpawdown.png', 'twopawsup.png'],
        'effects': ['left_click_effect.png', 'right_click_effect.png', 'sleepy1.png', 'sleepy2.png', 'sleepy3.png'],
        'table': ['table1.png']
      };
      
      let spriteCount = 0;
      let missingSprites = [];
      let hasPreview = false;
      let thumbnailPath = null;

      // Check each category
      for (const category of categories) {
        const categoryPath = path.join(skinPath, category);
        
        try {
          await fs.access(categoryPath);
          const files = await fs.readdir(categoryPath);
          
          for (const expectedFile of expectedSprites[category]) {
            if (files.includes(expectedFile)) {
              spriteCount++;
              
              // Use stock_face.png as thumbnail if available
              if (expectedFile === 'stock_face.png') {
                thumbnailPath = path.join(categoryPath, expectedFile);
                hasPreview = true;
              }
            } else {
              missingSprites.push(`${category}/${expectedFile}`);
            }
          }
        } catch (error) {
          // Category folder doesn't exist
          missingSprites.push(...expectedSprites[category].map(f => `${category}/${f}`));
        }
      }

      // Get folder modification time
      const stats = await fs.stat(skinPath);
      
      // Determine skin status
      let status = 'ready';
      if (missingSprites.length > 0) {
        status = missingSprites.length > 10 ? 'incomplete' : 'warning';
      }
      
      // Check if binary version exists
      const binaryPath = path.join(this.dataSkinsDir, skinName);
      let hasBinary = false;
      try {
        await fs.access(binaryPath);
        hasBinary = true;
      } catch (error) {
        // Binary doesn't exist
        if (status === 'ready') status = 'needs_conversion';
      }

      return {
        name: skinName,
        displayName: this.formatSkinName(skinName),
        path: skinPath,
        isDefault: false,
        status,
        spriteCount,
        missingSprites,
        lastModified: stats.mtime,
        thumbnailPath,
        hasPreview,
        hasBinary
      };
      
    } catch (error) {
      console.error(`❌ Error analyzing skin ${skinName}:`, error);
      return null;
    }
  }

  /**
   * Format skin name for display
   */
  formatSkinName(skinName) {
    return skinName
      .split(/[-_\s]+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Convert PNG skin to binary format
   */
  async convertSkinToBinary(skinName, progressCallback = null) {
    try {
      console.log(`🔄 Converting skin "${skinName}" to binary...`);
      
      if (progressCallback) {
        progressCallback({ phase: 'starting', progress: 0, message: 'Initializing conversion...' });
      }

      const pythonScript = path.join(this.projectRoot, 'v2_skin_converter.py');
      const skinsPath = this.skinsDir;
      
      // Check if Python script exists
      try {
        await fs.access(pythonScript);
      } catch (error) {
        throw new Error('Skin converter script not found. Please ensure v2_skin_converter.py exists in project root.');
      }

      return new Promise((resolve, reject) => {
        const python = spawn('python', [pythonScript, skinName], {
          cwd: this.projectRoot,
          stdio: ['pipe', 'pipe', 'pipe']
        });

        let output = '';
        let errorOutput = '';

        python.stdout.on('data', (data) => {
          const text = data.toString();
          output += text;
          console.log('Python output:', text.trim());
          
          // Parse progress from output
          if (progressCallback) {
            if (text.includes('Converting skin:')) {
              progressCallback({ phase: 'converting', progress: 25, message: `Converting skin: ${skinName}` });
            } else if (text.includes('✅')) {
              progressCallback({ phase: 'converting', progress: 75, message: 'Processing sprites...' });
            }
          }
        });

        python.stderr.on('data', (data) => {
          errorOutput += data.toString();
          console.error('Python error:', data.toString());
        });

        python.on('close', (code) => {
          if (code === 0) {
            console.log('✅ Skin conversion completed successfully');
            if (progressCallback) {
              progressCallback({ phase: 'completed', progress: 100, message: 'Conversion completed!' });
            }
            resolve({ success: true, output });
          } else {
            const error = `Skin conversion failed with code ${code}: ${errorOutput}`;
            console.error('❌', error);
            if (progressCallback) {
              progressCallback({ phase: 'error', progress: 0, message: 'Conversion failed!' });
            }
            reject(new Error(error));
          }
        });

        python.on('error', (error) => {
          console.error('❌ Failed to start Python process:', error);
          if (progressCallback) {
            progressCallback({ phase: 'error', progress: 0, message: 'Failed to start conversion process!' });
          }
          reject(new Error(`Failed to start Python process: ${error.message}`));
        });
      });
      
    } catch (error) {
      console.error('❌ Error converting skin to binary:', error);
      throw error;
    }
  }

  /**
   * Upload ZIP skin directly through Electron (integrated method)
   */
  async uploadSkinFromZip(zipFilePath, skinName, serialManager, validateOnly = false, progressCallback = null) {
    try {
      console.log(`📤 ${validateOnly ? 'Validating' : 'Uploading'} skin "${skinName}" from ZIP...`);
      
      // Validate dependencies first
      await this.validateDependencies();
      
      if (!validateOnly && (!serialManager || !serialManager.getConnectionStatus().isConnected)) {
        throw new Error('ESP32 not connected. Please connect to device first.');
      }

      if (progressCallback) {
        progressCallback({ phase: 'preparing', progress: 0, message: 'Extracting ZIP file...' });
      }

      // Extract and validate ZIP structure
      const extractedPath = await this.extractAndValidateZip(zipFilePath, progressCallback);
      
      if (validateOnly) {
        if (progressCallback) {
          progressCallback({ phase: 'completed', progress: 100, message: 'Validation completed successfully!' });
        }
        return { success: true, message: 'Skin structure is valid' };
      }

      // Convert PNGs to LVGL binary format
      if (progressCallback) {
        progressCallback({ phase: 'converting', progress: 20, message: 'Converting PNG sprites to binary...' });
      }
      
      const convertedSprites = await this.convertSpritesToBinary(extractedPath, progressCallback);
      
      // Validate total size before upload
      const totalSize = Object.values(convertedSprites).reduce((sum, data) => sum + data.length, 0);
      const maxUploadSize = 2 * 1024 * 1024; // 2MB limit
      
      if (totalSize > maxUploadSize) {
        throw new Error(
          `Skin too large: ${Math.round(totalSize/1024)}KB. Maximum allowed: ${Math.round(maxUploadSize/1024)}KB. ` +
          `Try reducing PNG file sizes or using fewer colors.`
        );
      }
      
      console.log(`📁 Total skin size: ${Math.round(totalSize/1024)}KB (${Object.keys(convertedSprites).length} files)`);
      
      // Upload to ESP32 via serial
      if (progressCallback) {
        progressCallback({ phase: 'uploading', progress: 50, message: 'Starting upload to ESP32...' });
      }
      
      const uploadResult = await this.uploadSpritesToESP32(skinName, convertedSprites, serialManager, progressCallback);
      
      if (progressCallback) {
        progressCallback({ phase: 'completed', progress: 100, message: 'Skin uploaded successfully!' });
      }

      // Cleanup temp files
      await this.cleanupTempFiles(extractedPath);

      console.log('✅ Skin upload completed successfully');
      return { success: true, message: 'Skin uploaded and activated successfully' };
      
    } catch (error) {
      console.error('Upload failed:', error);
      throw error;
    }
  }

  /**
   * Extract ZIP and validate skin structure
   */
  async extractAndValidateZip(zipFilePath, progressCallback = null) {
    const AdmZip = require('adm-zip');
    const os = require('os');
    
    try {
      const zip = new AdmZip(zipFilePath);
      const tempDir = path.join(os.tmpdir(), 'bongo-skin-' + Date.now());
      
      // Extract ZIP
      zip.extractAllTo(tempDir, true);
      
      if (progressCallback) {
        progressCallback({ phase: 'validating', progress: 10, message: 'Validating skin structure...' });
      }
      
      // Find skin folder (might be nested)
      let skinFolder = tempDir;
      const items = await fs.readdir(tempDir);
      
      // If there's only one folder, it might be the skin folder
      if (items.length === 1) {
        const itemPath = path.join(tempDir, items[0]);
        const stat = await fs.lstat(itemPath);
        if (stat.isDirectory()) {
          skinFolder = itemPath;
        }
      }
      
      // Validate required sprite structure
      const requiredSprites = {
        'body': ['standardbody1', 'bodyeartwitch'],
        'face': ['stock_face', 'happy_face', 'blink_face', 'sleepy_face'],  
        'paws': ['leftpawdown', 'rightpawdown', 'twopawsup'],
        'effects': ['left_click_effect', 'right_click_effect', 'sleepy1', 'sleepy2', 'sleepy3'],
        'table': ['table1']
      };
      
      const missingSprites = [];
      
      for (const [category, sprites] of Object.entries(requiredSprites)) {
        const categoryPath = path.join(skinFolder, category);
        
        try {
          const stat = await fs.lstat(categoryPath);
          if (!stat.isDirectory()) {
            missingSprites.push(`${category}/ folder`);
            continue;
          }
        } catch {
          missingSprites.push(`${category}/ folder`);
          continue;
        }
        
        for (const sprite of sprites) {
          const spritePath = path.join(categoryPath, `${sprite}.png`);
          try {
            await fs.access(spritePath);
          } catch {
            missingSprites.push(`${category}/${sprite}.png`);
          }
        }
      }
      
      if (missingSprites.length > 0) {
        throw new Error(`Missing required sprites: ${missingSprites.join(', ')}`);
      }
      
      console.log('✅ Skin structure validation passed');
      return skinFolder;
      
    } catch (error) {
      throw new Error(`ZIP validation failed: ${error.message}`);
    }
  }

  /**
   * Convert PNG sprites to LVGL binary format
   */
  async convertSpritesToBinary(skinFolder, progressCallback = null) {
    const sharp = require('sharp');
    
    const requiredSprites = {
      'body': ['standardbody1', 'bodyeartwitch'],
      'face': ['stock_face', 'happy_face', 'blink_face', 'sleepy_face'],
      'paws': ['leftpawdown', 'rightpawdown', 'twopawsup'],
      'effects': ['left_click_effect', 'right_click_effect', 'sleepy1', 'sleepy2', 'sleepy3'],
      'table': ['table1']
    };
    
    const convertedSprites = {};
    const totalSprites = Object.values(requiredSprites).flat().length;
    let processedSprites = 0;
    
    for (const [category, sprites] of Object.entries(requiredSprites)) {
      for (const sprite of sprites) {
        const pngPath = path.join(skinFolder, category, `${sprite}.png`);
        const binaryFilename = `${category}_${sprite}.bin`;
        
        if (progressCallback) {
          const progress = 20 + (processedSprites / totalSprites) * 30; // 20-50% range
          progressCallback({ 
            phase: 'converting', 
            progress: progress, 
            message: `Converting ${sprite}.png...` 
          });
        }
        
        try {
          // Convert PNG to RGBA buffer
          const { data, info } = await sharp(pngPath)
            .resize(64, 64, { kernel: sharp.kernel.lanczos3 })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          
          // Convert RGBA to RGB565A8 format (3 bytes per pixel)
          const rgb565a8 = this.convertToRGB565A8(data, info.width, info.height);
          
          // Upload raw RGB565A8 data directly (validation bypassed on ESP32)
          convertedSprites[binaryFilename] = rgb565a8;
          console.log(`✅ Converted ${sprite}.png (${rgb565a8.length} bytes raw RGB565A8)`);
          
        } catch (error) {
          throw new Error(`Failed to convert ${sprite}.png: ${error.message}`);
        }
        
        processedSprites++;
      }
    }
    
    console.log(`✅ Converted ${processedSprites} sprites to binary format`);
    return convertedSprites;
  }

  /**
   * Create BCAT format file with proper header (matching ESP32 sprite loader expectations)
   */
  createBCATFile(pixelData, width, height) {
    // BCAT header structure (matches v2_sprite_loader.h)
    const header = Buffer.alloc(16);
    let offset = 0;
    
    // Magic number "BCAT" (4 bytes)
    header.write('BCAT', offset, 4, 'ascii');
    offset += 4;
    
    // Width (2 bytes, little-endian)
    header.writeUInt16LE(width, offset);
    offset += 2;
    
    // Height (2 bytes, little-endian)
    header.writeUInt16LE(height, offset);
    offset += 2;
    
    // Format: LV_IMG_CF_RGB565A8 = 5 (2 bytes, little-endian)
    header.writeUInt16LE(5, offset);
    offset += 2;
    
    // Data size: 64*64*3 = 12288 (4 bytes, little-endian)
    header.writeUInt32LE(pixelData.length, offset);
    offset += 4;
    
    // Reserved padding (2 bytes)
    header.writeUInt16LE(0, offset);
    
    // Combine header + pixel data
    return Buffer.concat([header, pixelData]);
  }

  /**
   * Convert RGBA buffer to RGB565A8 format
   */
  convertToRGB565A8(rgbaData, width, height) {
    const rgb565a8 = Buffer.alloc(width * height * 3); // 3 bytes per pixel
    
    for (let i = 0; i < width * height; i++) {
      const r = rgbaData[i * 4];
      const g = rgbaData[i * 4 + 1];
      const b = rgbaData[i * 4 + 2];
      const a = rgbaData[i * 4 + 3];
      
      // Convert to RGB565 (16-bit)
      const r5 = (r >> 3) & 0x1F;
      const g6 = (g >> 2) & 0x3F;
      const b5 = (b >> 3) & 0x1F;
      const rgb565 = (r5 << 11) | (g6 << 5) | b5;
      
      // Store as little-endian RGB565 + Alpha
      rgb565a8[i * 3] = rgb565 & 0xFF;        // Low byte
      rgb565a8[i * 3 + 1] = (rgb565 >> 8) & 0xFF; // High byte
      rgb565a8[i * 3 + 2] = a;                // Alpha byte
    }
    
    return rgb565a8;
  }

  /**
   * CRC32 calculation for Node.js (matching ESP32 implementation)
   */
  calculateCRC32(data) {
    const polynomial = 0xEDB88320;
    let crc = 0xFFFFFFFF;
    
    for (let i = 0; i < data.length; i++) {
      crc ^= data[i];
      for (let j = 0; j < 8; j++) {
        if (crc & 1) {
          crc = (crc >>> 1) ^ polynomial;
        } else {
          crc = crc >>> 1;
        }
      }
    }
    
    return (crc ^ 0xFFFFFFFF) >>> 0; // Ensure unsigned 32-bit
  }

  /**
   * Upload converted sprites to ESP32 using new protocol v3 with CRC32 and proper back-pressure
   */
  async uploadSpritesToESP32(skinName, convertedSprites, serialManager, progressCallback = null) {
    const totalFiles = Object.keys(convertedSprites).length;
    let protocolSettings = { b64Max: 100, binChunk: 75 }; // Safe defaults
    
    try {
      // Step 1: Negotiate protocol parameters
      const startCommand = `SKIN_UPLOAD_START:${skinName}:${totalFiles}`;
      console.log(`🚀 Starting new upload protocol v3: "${startCommand}"`);
      await serialManager.sendCommand(startCommand);
      
      // Parse negotiation response
      const negotiationResponse = await this.waitForResponse(serialManager, 'UPLOAD_START_ACK', 10000);
      const ackMatch = negotiationResponse.match(/B64MAX=(\d+)\s+VER=(\d+)/);
      
      if (ackMatch) {
        protocolSettings.b64Max = parseInt(ackMatch[1]);
        protocolSettings.binChunk = Math.floor(protocolSettings.b64Max / 4) * 3; // Ensure multiple of 3
        console.log(`✅ Protocol negotiated: B64MAX=${protocolSettings.b64Max}, BIN_CHUNK=${protocolSettings.binChunk}`);
      } else {
        console.log(`⚠️ Using default protocol settings: B64MAX=${protocolSettings.b64Max}`);
      }
      
      if (progressCallback) {
        progressCallback({ phase: 'uploading', progress: 55, message: 'Protocol negotiated, starting upload...' });
      }
      
      let uploadedFiles = 0;
      
      // Step 2: Upload each file with new protocol
      for (const [filename, binaryData] of Object.entries(convertedSprites)) {
        if (progressCallback) {
          const progress = 55 + (uploadedFiles / totalFiles) * 35; // 55-90% range
          progressCallback({ 
            phase: 'uploading', 
            progress: progress, 
            message: `Uploading ${filename}...` 
          });
        }
        
        // Start file with new protocol: SKIN_FILE_START:filename:bin_size:bin_chunk
        const fileStartCommand = `SKIN_FILE_START:${filename}:${binaryData.length}:${protocolSettings.binChunk}`;
        await serialManager.sendCommand(fileStartCommand);
        await this.waitForResponse(serialManager, `FILE_START_ACK ${filename}`, 5000);
        
        // Upload file in chunks with CRC32 verification
        let bytesUploaded = 0;
        let seq = 0;
        let retryCount = 0;
        const maxRetries = 3;
        let fileCrc = 0xFFFFFFFF; // Initialize CRC for whole file
        
        console.log(`📝 Starting file: ${filename} (${binaryData.length} bytes, chunk size: ${protocolSettings.binChunk})`);
        
        while (bytesUploaded < binaryData.length) {
          try {
            const chunk = binaryData.slice(bytesUploaded, bytesUploaded + protocolSettings.binChunk);
            const base64Chunk = chunk.toString('base64');
            
            // Ensure Base64 is exactly B64MAX length by padding if needed
            const paddedBase64 = base64Chunk.padEnd(protocolSettings.b64Max, '=').substring(0, protocolSettings.b64Max);
            
            // Calculate CRC32 of the decoded chunk
            const chunkCrc = this.calculateCRC32(chunk);
            const chunkCrcHex = chunkCrc.toString(16).padStart(8, '0');
            
            // Update file CRC
            for (let i = 0; i < chunk.length; i++) {
              fileCrc ^= chunk[i];
              for (let j = 0; j < 8; j++) {
                if (fileCrc & 1) {
                  fileCrc = (fileCrc >>> 1) ^ 0xEDB88320;
                } else {
                  fileCrc = fileCrc >>> 1;
                }
              }
            }
            
            // Telemetry for first 3 chunks
            if (seq < 3) {
              console.log(`📊 Chunk ${seq}: ${chunk.length} bytes, CRC32 ${chunkCrcHex}, Base64 ${paddedBase64.length} chars`);
            }
            
            // Send data chunk: SFD:seq:crc32_hex:base64_payload (shortened for buffer limits)
            const dataCommand = `SFD:${seq}:${chunkCrcHex}:${paddedBase64}`;
            await serialManager.sendCommand(dataCommand);
            
            // Wait for specific ACK: FILE_ACK filename seq=X bytes=Y crc=Z
            const expectedAckPattern = `FILE_ACK ${filename} seq=${seq}`;
            const ackResponse = await this.waitForResponse(serialManager, expectedAckPattern, 10000);
            
            // Validate ACK response
            const ackMatch = ackResponse.match(/bytes=(\d+)\s+crc=([0-9a-fA-F]+)/);
            if (ackMatch) {
              const ackBytes = parseInt(ackMatch[1]);
              const ackCrc = ackMatch[2].toLowerCase();
              
              if (ackCrc !== chunkCrcHex) {
                throw new Error(`CRC mismatch: sent ${chunkCrcHex}, ESP32 got ${ackCrc}`);
              }
            }
            
            bytesUploaded += chunk.length;
            seq++;
            retryCount = 0; // Reset retry count on success
            
            // Back-pressure: wait for ACK before sending next chunk
            await new Promise(resolve => setTimeout(resolve, 50));
            
          } catch (error) {
            retryCount++;
            if (retryCount >= maxRetries) {
              throw new Error(`Failed to upload chunk ${seq} after ${maxRetries} retries: ${error.message}`);
            }
            console.warn(`⚠️ Chunk ${seq} upload failed, retrying (${retryCount}/${maxRetries}): ${error.message}`);
            
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
        
        // Finalize file with CRC32 of entire file
        const finalCrc = (fileCrc ^ 0xFFFFFFFF) >>> 0;
        const finalCrcHex = finalCrc.toString(16).padStart(8, '0');
        
        await serialManager.sendCommand(`SKIN_FILE_END:${filename}:${finalCrcHex}`);
        const fileCompleteResponse = await this.waitForResponse(serialManager, `FILE_COMPLETE ${filename}`, 5000);
        
        // Validate final response
        const completeMatch = fileCompleteResponse.match(/bytes=(\d+)\s+crc=([0-9a-fA-F]+)/);
        if (completeMatch) {
          const completeCrc = completeMatch[2].toLowerCase();
          if (completeCrc !== finalCrcHex) {
            throw new Error(`Final CRC mismatch: calculated ${finalCrcHex}, ESP32 got ${completeCrc}`);
          }
        }
        
        uploadedFiles++;
        console.log(`✅ File completed: ${filename} (${binaryData.length} bytes, CRC32 ${finalCrcHex})`);
      }
      
      // Step 3: Complete upload session
      await serialManager.sendCommand(`SKIN_UPLOAD_COMPLETE:${skinName}`);
      await this.waitForResponse(serialManager, `UPLOAD_COMPLETE_ACK ${skinName}`, 10000);
      
      if (progressCallback) {
        progressCallback({ phase: 'finalizing', progress: 95, message: 'Activating skin...' });
      }
      
      // Load the uploaded skin
      await serialManager.sendCommand(`SKIN_LOAD:${skinName}`);
      await this.waitForResponse(serialManager, `SKIN_LOADED:${skinName}`, 5000);
      
      console.log(`🎉 Skin "${skinName}" uploaded and activated successfully using protocol v3`);
      return { success: true };
      
    } catch (error) {
      console.error('Upload failed:', error);
      throw new Error(`New protocol upload failed: ${error.message}`);
    }
  }

  /**
   * Wait for specific response from ESP32 with improved error handling
   */
  async waitForResponse(serialManager, expectedPrefix, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      console.log(`🔧 Waiting for ESP32 response: "${expectedPrefix}" (timeout: ${timeoutMs}ms)`);
      
      const timeout = setTimeout(() => {
        serialManager.eventEmitter.removeListener('serial-data', handleResponse);
        const errorMsg = `ESP32 did not respond within ${timeoutMs/1000} seconds. Expected: "${expectedPrefix}". ` +
                        `Check ESP32 connection and ensure it's not busy with other operations.`;
        console.error(`❌ ${errorMsg}`);
        reject(new Error(errorMsg));
      }, timeoutMs);
      
      const handleResponse = (data) => {
        const cleanData = data.toString().trim();
        console.log(`📬 ESP32 response: "${cleanData}"`);
        
        if (cleanData.startsWith(expectedPrefix)) {
          console.log(`✅ Got expected response: "${cleanData}"`);
          clearTimeout(timeout);
          serialManager.eventEmitter.removeListener('serial-data', handleResponse);
          resolve(cleanData);
        } else if (cleanData.startsWith('ERROR:')) {
          console.error(`❌ ESP32 error response: "${cleanData}"`);
          clearTimeout(timeout);
          serialManager.eventEmitter.removeListener('serial-data', handleResponse);
          const errorMsg = `ESP32 reported error: ${cleanData.substring(6)}. Check ESP32 logs for details.`;
          reject(new Error(errorMsg));
        } else {
          // Log but don't process - might be response to different command
          console.log(`🔍 Ignoring response: "${cleanData}" (waiting for "${expectedPrefix}")`);
        }
      };
      
      serialManager.eventEmitter.on('serial-data', handleResponse);
    });
  }

  /**
   * Cleanup temporary files
   */
  async cleanupTempFiles(tempPath) {
    try {
      await fs.rm(tempPath, { recursive: true, force: true });
      console.log('🧹 Cleaned up temporary files');
    } catch (error) {
      console.warn('Warning: Failed to cleanup temp files:', error);
    }
  }

  /**
   * DEPRECATED: Use uploadSkinFromZip instead
   * This method is kept for backward compatibility but should not be used
   */
  async uploadSkinToESP32(skinName, serialManager, progressCallback = null) {
    console.warn('⚠️ uploadSkinToESP32 is deprecated. Use uploadSkinFromZip instead.');
    throw new Error('uploadSkinToESP32 is deprecated. Please use the integrated upload method.');
  }

  /**
   * Upload binary files to ESP32 LittleFS
   */
  async uploadBinaryFiles(skinName, serialManager, progressCallback = null) {
    try {
      const binaryPath = path.join(this.dataSkinsDir, skinName);
      const categories = ['body', 'face', 'paws', 'effects', 'table'];
      
      let totalFiles = 0;
      let uploadedFiles = 0;

      // Count total files first
      for (const category of categories) {
        const categoryPath = path.join(binaryPath, category);
        try {
          const files = await fs.readdir(categoryPath);
          totalFiles += files.filter(f => f.endsWith('.bin')).length;
        } catch (error) {
          // Category doesn't exist, skip
        }
      }

      console.log(`📁 Uploading ${totalFiles} binary files for skin "${skinName}"`);

      // Upload each category
      for (const category of categories) {
        const categoryPath = path.join(binaryPath, category);
        
        try {
          const files = await fs.readdir(categoryPath);
          const binFiles = files.filter(f => f.endsWith('.bin'));

          for (const filename of binFiles) {
            const localFile = path.join(categoryPath, filename);
            const remotePath = `/skins/${skinName}/${category}/${filename}`;
            
            console.log(`📤 Uploading: ${filename}`);
            
            // Upload file using the file transfer protocol
            await this.uploadFileToESP32(localFile, remotePath, serialManager);
            
            uploadedFiles++;
            
            if (progressCallback) {
              const progress = (uploadedFiles / totalFiles) * 100;
              progressCallback(progress);
            }
          }
        } catch (error) {
          console.log(`⚠️ Category ${category} not found, skipping...`);
        }
      }

      console.log(`✅ Successfully uploaded ${uploadedFiles} files`);
      return { success: true, filesUploaded: uploadedFiles };

    } catch (error) {
      console.error('❌ Error uploading binary files:', error);
      throw error;
    }
  }

  /**
   * Upload file to ESP32 using file transfer protocol
   */
  async uploadFileToESP32(localPath, remotePath, serialManager) {
    try {
      // Read file data
      const fileData = await fs.readFile(localPath);
      console.log(`  📄 File size: ${fileData.length} bytes`);
      
      // Step 1: Send file start command
      const startCommand = `FILE_START:${remotePath}:${fileData.length}`;
      await serialManager.sendCommand(startCommand);
      
      // Wait for ESP32 to acknowledge
      await this.waitForResponse(serialManager, 'FILE_READY', 3000);
      
      // Step 2: Send file data in chunks (base64 encoded)
      const chunkSize = 512; // Adjust based on ESP32 buffer capacity
      const totalChunks = Math.ceil(fileData.length / chunkSize);
      
      for (let i = 0; i < totalChunks; i++) {
        const start = i * chunkSize;
        const end = Math.min(start + chunkSize, fileData.length);
        const chunk = fileData.slice(start, end);
        
        // Convert chunk to base64
        const base64Chunk = chunk.toString('base64');
        const dataCommand = `FILE_DATA:${base64Chunk}`;
        
        await serialManager.sendCommand(dataCommand);
        
        // Wait for progress confirmation
        await this.waitForResponse(serialManager, 'FILE_PROGRESS', 1000);
        
        // Small delay to prevent overwhelming the ESP32
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      
      // Step 3: Send file end command
      await serialManager.sendCommand('FILE_END');
      
      // Wait for completion confirmation
      await this.waitForResponse(serialManager, 'FILE_COMPLETE', 5000);
      
      console.log(`  ✅ Successfully uploaded: ${remotePath}`);
      
    } catch (error) {
      console.error(`  ❌ Failed to upload ${remotePath}:`, error);
      throw error;
    }
  }

  /**
   * Wait for specific response from ESP32
   */
  async waitForResponse(serialManager, expectedPrefix, timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        serialManager.eventEmitter.removeListener('serial-data', onData);
        reject(new Error(`Timeout waiting for ${expectedPrefix}`));
      }, timeoutMs);
      
      const onData = (response) => {
        if (response.startsWith(expectedPrefix)) {
          clearTimeout(timeout);
          serialManager.eventEmitter.removeListener('serial-data', onData);
          resolve(response);
        } else if (response.startsWith('FILE_ERROR:')) {
          clearTimeout(timeout);
          serialManager.eventEmitter.removeListener('serial-data', onData);
          reject(new Error(`ESP32 file error: ${response}`));
        }
      };
      
      serialManager.eventEmitter.on('serial-data', onData);
    });
  }

  /**
   * Get current skin status from ESP32
   */
  async getCurrentSkinFromESP32(serialManager) {
    try {
      if (!serialManager || !serialManager.getConnectionStatus().isConnected) {
        return { name: 'unknown', status: 'disconnected' };
      }

      // Send status query command
      await serialManager.sendCommand('SKIN_STATUS');
      
      // For now, return a placeholder
      // In the future, this would parse the response
      return { name: 'default', status: 'active' };
      
    } catch (error) {
      console.error('❌ Error getting current skin from ESP32:', error);
      return { name: 'unknown', status: 'error' };
    }
  }

  /**
   * Get list of available skins
   */
  getAvailableSkins() {
    return this.availableSkins;
  }

  /**
   * Get skin by name
   */
  getSkinByName(name) {
    return this.availableSkins.find(skin => skin.name === name);
  }

  /**
   * Refresh skin list
   */
  async refreshSkins() {
    try {
      await this.discoverSkins();
      this.eventEmitter.emit('skins-updated', this.availableSkins);
      return this.availableSkins;
    } catch (error) {
      console.error('❌ Error refreshing skins:', error);
      throw error;
    }
  }

  /**
   * Validate that all required dependencies are available
   */
  async validateDependencies() {
    const missingDeps = [];
    
    // Check for Sharp.js
    try {
      require('sharp');
    } catch (error) {
      missingDeps.push('sharp (image processing)');
    }
    
    // Check for AdmZip
    try {
      require('adm-zip');
    } catch (error) {
      missingDeps.push('adm-zip (ZIP file handling)');
    }
    
    // Check for crypto (should be built-in)
    try {
      require('crypto');
    } catch (error) {
      missingDeps.push('crypto (checksums)');
    }
    
    if (missingDeps.length > 0) {
      throw new Error(
        `Missing required dependencies: ${missingDeps.join(', ')}. ` +
        `Please run 'npm install' in the bongo-cat-electron directory.`
      );
    }
    
    console.log('✅ All dependencies validated');
  }

  /**
   * Get preview image path for a specific skin and sprite
   */
  async getSkinPreviewPath(skinName, spriteName = 'stock_face') {
    try {
      const skinPath = path.join(this.projectRoot, 'skins', skinName);
      
      if (!fsSync.existsSync(skinPath)) {
        console.log(`⚠️ Skin path not found: ${skinPath}`);
        return null;
      }

      // Try face sprite first (best for preview)
      const facePath = path.join(skinPath, 'face', `${spriteName}.png`);
      if (fsSync.existsSync(facePath)) {
        return facePath;
      }

      // Fallback to stock_face if specific sprite not found
      if (spriteName !== 'stock_face') {
        const stockFacePath = path.join(skinPath, 'face', 'stock_face.png');
        if (fsSync.existsSync(stockFacePath)) {
          return stockFacePath;
        }
      }

      // Fallback to any face sprite
      const faceDir = path.join(skinPath, 'face');
      if (fsSync.existsSync(faceDir)) {
        const faceFiles = fsSync.readdirSync(faceDir).filter(file => file.endsWith('.png'));
        if (faceFiles.length > 0) {
          return path.join(faceDir, faceFiles[0]);
        }
      }

      // Last resort: try body sprites
      const bodyDir = path.join(skinPath, 'body');
      if (fsSync.existsSync(bodyDir)) {
        const bodyFiles = fsSync.readdirSync(bodyDir).filter(file => file.endsWith('.png'));
        if (bodyFiles.length > 0) {
          return path.join(bodyDir, bodyFiles[0]);
        }
      }

      console.log(`⚠️ No preview image found for skin: ${skinName}`);
      return null;

    } catch (error) {
      console.error(`❌ Error getting preview path for ${skinName}:`, error);
      return null;
    }
  }
}

module.exports = SkinManager;
