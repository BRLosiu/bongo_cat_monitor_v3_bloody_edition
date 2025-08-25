const fs = require('fs').promises;
const fsSync = require('fs'); // Add synchronous fs methods
const path = require('path');
const { spawn } = require('child_process');

class SkinManager {
  constructor(eventEmitter) {
    this.eventEmitter = eventEmitter;
    // Fix path resolution - go up from bongo-cat-electron/src/ to project root
    this.projectRoot = path.resolve(__dirname, '../..');
    this.skinsDir = path.join(this.projectRoot, 'skins');
    this.dataSkinsDir = path.join(this.projectRoot, 'data', 'skins');
    this.toolsDir = path.join(this.projectRoot, 'tools');
    this.availableSkins = [];
    
    // Debug logging
    console.log('🔍 SkinManager paths:');
    console.log('  Project root:', this.projectRoot);
    console.log('  Skins dir:', this.skinsDir);
    console.log('  Data skins dir:', this.dataSkinsDir);
    console.log('  Tools dir:', this.toolsDir);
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
   * Upload PNG/binary skin to ESP32 using integrated uploader
   */
  async uploadSkinToESP32(skinName, serialManager, progressCallback = null) {
    try {
      console.log(`📤 Uploading skin "${skinName}" to ESP32...`);
      
      if (!serialManager || !serialManager.getConnectionStatus().isConnected) {
        throw new Error('ESP32 not connected. Please connect to device first.');
      }

      if (progressCallback) {
        progressCallback({ phase: 'preparing', progress: 0, message: 'Preparing upload...' });
      }

      // Handle stock skin (load default on ESP32)
      if (skinName === 'stock' || skinName === 'default') {
        console.log('🔄 Switching to stock skin...');
        
        if (progressCallback) {
          progressCallback({ phase: 'uploading', progress: 50, message: 'Switching to stock skin...' });
        }

        // Send stock skin command
        await serialManager.sendCommand('SKIN_LOAD_STOCK');
        
        // Wait for processing
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        if (progressCallback) {
          progressCallback({ phase: 'completed', progress: 100, message: 'Stock skin applied!' });
        }

        console.log('✅ Stock skin applied');
        return { success: true };
      }

      // Use the integrated uploader script for PNG/binary conversion and upload
      const pythonScript = path.join(this.projectRoot, 'v2_skin_uploader.py');
      const connectionStatus = serialManager.getConnectionStatus();
      const comPort = connectionStatus.port;
      
      if (!comPort) {
        throw new Error('No COM port available for ESP32 connection.');
      }

      // Check if Python script exists
      try {
        await fs.access(pythonScript);
      } catch (error) {
        throw new Error('Skin uploader script not found. Please ensure v2_skin_uploader.py exists in project root.');
      }

      return new Promise((resolve, reject) => {
        const python = spawn('python', [pythonScript, skinName, comPort], {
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
              progressCallback({ phase: 'converting', progress: 10, message: 'Converting PNG to binary...' });
            } else if (text.includes('Converting:')) {
              progressCallback({ phase: 'converting', progress: 25, message: 'Processing sprites...' });
            } else if (text.includes('Conversion successful')) {
              progressCallback({ phase: 'converting', progress: 40, message: 'Conversion completed!' });
            } else if (text.includes('Connecting to ESP32')) {
              progressCallback({ phase: 'uploading', progress: 50, message: 'Connecting to ESP32...' });
            } else if (text.includes('Uploading:')) {
              progressCallback({ phase: 'uploading', progress: 70, message: 'Uploading sprite files...' });
            } else if (text.includes('Progress:')) {
              // Extract progress percentage from "Progress: XX.X%"
              const match = text.match(/Progress:\s*(\d+\.?\d*)%/);
              if (match) {
                const percentage = Math.min(90, 70 + (parseFloat(match[1]) * 0.2)); // 70-90% range
                progressCallback({ phase: 'uploading', progress: percentage, message: 'Transferring files...' });
              }
            } else if (text.includes('Testing skin loading')) {
              progressCallback({ phase: 'finalizing', progress: 90, message: 'Activating skin...' });
            } else if (text.includes('SKIN_LOADED')) {
              progressCallback({ phase: 'completed', progress: 100, message: 'Skin uploaded and activated!' });
            }
          }
        });

        python.stderr.on('data', (data) => {
          errorOutput += data.toString();
          console.error('Python error:', data.toString());
        });

        python.on('close', (code) => {
          if (code === 0) {
            console.log('✅ Skin upload completed successfully');
            if (progressCallback) {
              progressCallback({ phase: 'completed', progress: 100, message: 'Skin uploaded and activated!' });
            }
            resolve({ success: true, output });
          } else {
            const error = `Skin upload failed with code ${code}: ${errorOutput}`;
            console.error('❌', error);
            if (progressCallback) {
              progressCallback({ phase: 'error', progress: 0, message: 'Upload failed!' });
            }
            reject(new Error(error));
          }
        });

        python.on('error', (error) => {
          console.error('❌ Failed to start Python process:', error);
          if (progressCallback) {
            progressCallback({ phase: 'error', progress: 0, message: 'Failed to start upload process!' });
          }
          reject(new Error(`Failed to start Python process: ${error.message}`));
        });
      });
      
    } catch (error) {
      console.error('❌ Error uploading skin to ESP32:', error);
      if (progressCallback) {
        progressCallback({ phase: 'error', progress: 0, message: error.message });
      }
      throw error;
    }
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
