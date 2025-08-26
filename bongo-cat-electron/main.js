const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const { EventEmitter } = require('events');

// Import our custom modules
const SettingsManager = require('./src/settings');
const ESP32SerialManager = require('./src/serial');
const SystemMonitor = require('./src/system-monitor');
const KeyboardMonitor = require('./src/keyboard-monitor');
const SkinManager = require('./src/skin-manager');

const isDev = process.argv.includes('--dev');

// Keep a global reference of the window object
let mainWindow;
let tray;
let isQuitting = false;

// Initialize global instances
let eventEmitter;
let settingsManager;
let esp32SerialManager;
let systemMonitor;
let keyboardMonitor;
let skinManager;

// Monitoring state
let monitoringActive = false;

// Development mode indicator
if (isDev) {
  console.log('Running in development mode');
}

function createWindow() {
  // Create the browser window
  mainWindow = new BrowserWindow({
    width: 400,
    height: 600,
    minWidth: 350,
    minHeight: 500,
    webPreferences: {
      nodeIntegration: false, // Security: disable node integration
      contextIsolation: true, // Security: enable context isolation
      preload: path.join(__dirname, 'preload.js'), // Use preload script
      enableRemoteModule: false // Security: disable remote module
    },
    icon: path.join(__dirname, 'assets', 'icons', 'icon.png'),
    show: false, // Don't show until ready
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default'
  });

  // Load the app
  mainWindow.loadFile('renderer/index.html');

  // Show window when ready to prevent visual flash
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    
    // Open DevTools in development
    if (isDev) {
      mainWindow.webContents.openDevTools();
    }
  });

  // Handle window closed
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Handle window close (minimize to tray instead of quit)
  mainWindow.on('close', (event) => {
    if (!isQuitting && process.platform === 'darwin') {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  // Handle window minimize (hide on Mac)
  mainWindow.on('minimize', (event) => {
    if (process.platform === 'darwin') {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  // Create tray icon
  const iconPath = path.join(__dirname, 'assets', 'icons', 'tray.png');
  const trayIcon = nativeImage.createFromPath(iconPath);
  tray = new Tray(trayIcon.resize({ width: 16, height: 16 }));

  // Create context menu
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show Bongo Cat',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Settings',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
          mainWindow.webContents.send('show-settings');
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Quit Bongo Cat',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.setToolTip('Bongo Cat - ESP32 Desktop Companion');

  // Handle tray click
  tray.on('click', () => {
    if (mainWindow) {
      mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
    }
  });
}

// Initialize application modules
function initializeModules() {
  try {
    // Create event emitter for inter-module communication
    eventEmitter = new EventEmitter();
    
    // Initialize managers
    settingsManager = new SettingsManager();
    esp32SerialManager = new ESP32SerialManager(eventEmitter);
    systemMonitor = new SystemMonitor(eventEmitter);
    keyboardMonitor = new KeyboardMonitor(eventEmitter);
    skinManager = new SkinManager(eventEmitter);
    
    // Set up event forwarding to renderer
    setupEventForwarding();
    
    console.log('All modules initialized successfully');
  } catch (error) {
    console.error('Failed to initialize modules:', error);
  }
}

// Setup event forwarding from modules to renderer
function setupEventForwarding() {
  eventEmitter.on('connection-change', (data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('connection-change', data);
    }
  });
  
  // Combined stats handler for ESP32 protocol
  let lastSystemStats = { cpu: 0, memory: 0 };
  let lastTypingStats = { wpm: 0, isActive: false };
  
  eventEmitter.on('system-stats', (stats) => {
    console.log('📊 System stats event received in main:', stats);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('system-stats', stats);
      console.log('📊 System stats sent to renderer');
    }
    
    // Cache system stats for combined sending
    lastSystemStats = stats;
  });
  
  eventEmitter.on('typing-stats', (stats) => {
    console.log('⌨️ Typing stats event received in main:', stats);
    
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('typing-stats', stats);
      console.log('⌨️ Typing stats sent to renderer');
    }
    
    // Cache typing stats for combined sending
    lastTypingStats = stats;
  });
  
  // Handle keyboard fallback notifications
  eventEmitter.on('keyboard-fallback', (data) => {
    console.log('⚠️ Keyboard monitoring fallback mode enabled');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('keyboard-fallback', data);
    }
  });
  
  // FAST STATS SENDING - Responsive like Python app
  setInterval(() => {
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      // Send stats more frequently during active typing (like Python app)
      const isTypingActive = lastTypingStats && lastTypingStats.isActive;
      esp32SerialManager.sendCombinedStats(lastSystemStats, lastTypingStats);
    }
  }, 1000); // 1 second for responsive animations (was 2000ms)
  
  // Auto-start monitoring when app is ready
  setTimeout(async () => {
    try {
      console.log('🚀 Auto-starting system monitoring...');
      if (systemMonitor) {
        const result = await systemMonitor.startMonitoring(2000); // 2-second intervals
        console.log('✅ System monitoring result:', result);
        console.log('📊 System monitor isMonitoring:', systemMonitor.isActive());
        
        // Force an immediate stats update
        const initialStats = await systemMonitor.getCurrentStats();
        console.log('📊 Initial system stats:', initialStats);
        
        // Test if it's actually working
        setTimeout(async () => {
          try {
            const testStats = await systemMonitor.getCurrentStats();
            console.log('🧪 Test system stats after startup:', testStats);
          } catch (testError) {
            console.error('❌ System monitoring test failed:', testError);
          }
        }, 3000);
      } else {
        console.error('❌ System monitor is null/undefined');
      }
      
      console.log('🚀 Auto-starting keyboard monitoring...');
      if (keyboardMonitor) {
        const kbResult = await keyboardMonitor.startMonitoring();
        console.log('✅ Keyboard monitoring result:', kbResult);
        console.log('🧪 Type something now to test if keyboard monitoring works...');
        console.log('💡 If no keys are detected, check permissions or run as administrator');
        
        // Test keyboard stats
        setTimeout(() => {
          try {
            const testKbStats = keyboardMonitor.getCurrentStats();
            console.log('🧪 Test keyboard stats after startup:', testKbStats);
          } catch (testError) {
            console.error('❌ Keyboard monitoring test failed:', testError);
          }
        }, 3000);
      } else {
        console.error('❌ Keyboard monitor is null/undefined');
      }
      
      // Auto-start as monitoring state
      monitoringActive = true;
      console.log('📊 Monitoring state set to active');
      
    } catch (error) {
      console.error('Failed to auto-start monitoring:', error);
    }
  }, 1000); // Start after 1 second delay
  
  eventEmitter.on('serial-data', (data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('serial-data', data);
    }
  });
}

// App event handlers
app.whenReady().then(() => {
  // Initialize modules first
  initializeModules();
  
  // Create UI
  createWindow();
  createTray();

  // Handle app activation (macOS)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else if (mainWindow) {
      mainWindow.show();
    }
  });
});

// Quit when all windows are closed
app.on('window-all-closed', () => {
  // On macOS, keep app running even when all windows are closed
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Handle app quit
app.on('before-quit', () => {
  isQuitting = true;
});

// Security: Prevent new window creation
app.on('web-contents-created', (event, contents) => {
  contents.on('new-window', (event, navigationUrl) => {
    event.preventDefault();
  });
});

// =============================================================================
// IPC HANDLERS - Bridge between renderer and backend modules
// =============================================================================

// App Info Handlers
ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('get-platform', () => {
  return process.platform;
});

// Serial Communication Handlers
ipcMain.handle('get-serial-ports', async () => {
  try {
    if (!esp32SerialManager) {
      throw new Error('Serial manager not initialized');
    }
    return await esp32SerialManager.getAvailablePorts();
  } catch (error) {
    console.error('Get serial ports error:', error);
    throw error;
  }
});

ipcMain.handle('connect-to-device', async (event, port) => {
  try {
    if (!esp32SerialManager) {
      throw new Error('Serial manager not initialized');
    }
    
    const esp32Settings = settingsManager.getESP32Settings();
    const result = await esp32SerialManager.connectToDevice(port, esp32Settings);
    
    // Save successful port for auto-connect
    if (result.success) {
      settingsManager.saveLastUsedPort(port);
    }
    
    return result;
  } catch (error) {
    console.error('Connect to device error:', error);
    throw error;
  }
});

ipcMain.handle('disconnect-device', async () => {
  try {
    if (!esp32SerialManager) {
      throw new Error('Serial manager not initialized');
    }
    return await esp32SerialManager.disconnect();
  } catch (error) {
    console.error('Disconnect device error:', error);
    throw error;
  }
});

ipcMain.handle('send-serial-data', async (event, data) => {
  try {
    if (!esp32SerialManager) {
      throw new Error('Serial manager not initialized');
    }
    await esp32SerialManager.sendCommand(data);
    return { success: true };
  } catch (error) {
    console.error('Send serial data error:', error);
    throw error;
  }
});

ipcMain.handle('send-serial-command', async (event, command) => {
  try {
    if (!esp32SerialManager) {
      throw new Error('Serial manager not initialized');
    }
    console.log('Sending serial command:', command);
    await esp32SerialManager.sendCommand(command);
    return { success: true };
  } catch (error) {
    console.error('Send serial command error:', error);
    throw error;
  }
});

// System Monitoring Handlers
ipcMain.handle('get-system-stats', async () => {
  try {
    if (!systemMonitor) {
      console.error('System monitor not initialized');
      throw new Error('System monitor not initialized');
    }
    const stats = await systemMonitor.getCurrentStats();
    console.log('📊 IPC get-system-stats returning:', stats);
    return stats;
  } catch (error) {
    console.error('Get system stats error:', error);
    throw error;
  }
});

ipcMain.handle('start-monitoring', async () => {
  try {
    if (!systemMonitor) {
      throw new Error('System monitor not initialized');
    }
    
    const updateInterval = settingsManager.getUpdateInterval();
    const result = await systemMonitor.startMonitoring(updateInterval);
    
    if (result.success) {
      monitoringActive = true;
      
      // Send time updates every minute
      setInterval(async () => {
        if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
          await esp32SerialManager.sendTimeUpdate();
        }
      }, 60000);
    }
    
    return result;
  } catch (error) {
    console.error('Start monitoring error:', error);
    throw error;
  }
});

ipcMain.handle('stop-monitoring', async () => {
  try {
    if (!systemMonitor) {
      throw new Error('System monitor not initialized');
    }
    
    const result = systemMonitor.stopMonitoring();
    monitoringActive = false;
    
    return result;
  } catch (error) {
    console.error('Stop monitoring error:', error);
    throw error;
  }
});

// Keyboard Monitoring Handlers
ipcMain.handle('start-keyboard-monitoring', async () => {
  try {
    if (!keyboardMonitor) {
      throw new Error('Keyboard monitor not initialized');
    }
    return await keyboardMonitor.startMonitoring();
  } catch (error) {
    console.error('Start keyboard monitoring error:', error);
    throw error;
  }
});

ipcMain.handle('stop-keyboard-monitoring', async () => {
  try {
    if (!keyboardMonitor) {
      throw new Error('Keyboard monitor not initialized');
    }
    return await keyboardMonitor.stopMonitoring();
  } catch (error) {
    console.error('Stop keyboard monitoring error:', error);
    throw error;
  }
});

ipcMain.handle('get-typing-stats', async () => {
  try {
    if (!keyboardMonitor) {
      console.error('Keyboard monitor not initialized');
      throw new Error('Keyboard monitor not initialized');
    }
    const stats = keyboardMonitor.getCurrentStats();
    console.log('⌨️ IPC get-typing-stats returning:', stats);
    return stats;
  } catch (error) {
    console.error('Get typing stats error:', error);
    throw error;
  }
});

// Settings Management Handlers
ipcMain.handle('get-settings', async () => {
  try {
    if (!settingsManager) {
      throw new Error('Settings manager not initialized');
    }
    return settingsManager.getAllSettings();
  } catch (error) {
    console.error('Get settings error:', error);
    throw error;
  }
});

ipcMain.handle('apply-settings', async (event, settings) => {
  try {
    console.log('Applying settings temporarily (not saving to disk):', settings);
    
    // Validate settings object
    if (!settings || typeof settings !== 'object') {
      throw new Error('Invalid settings object provided');
    }
    
    // Check if core modules are initialized
    console.log('Module status:', {
      systemMonitor: !!systemMonitor,
      esp32SerialManager: !!esp32SerialManager,
      settingsManager: !!settingsManager
    });
    
    // Apply settings that affect monitoring without saving to disk
    if (settings.updateInterval && systemMonitor && systemMonitor.isActive()) {
      try {
        systemMonitor.updateInterval(settings.updateInterval);
      } catch (error) {
        console.error('Failed to update monitoring interval:', error);
        // Don't throw - this shouldn't prevent other settings from applying
      }
    }
    
    // Send settings to ESP32 device if connected
    if (esp32SerialManager && esp32SerialManager.isConnected) {
      try {
        await esp32SerialManager.sendDisplaySettings(settings);
        console.log('Settings sent to ESP32 device successfully');
      } catch (error) {
        console.error('Failed to send settings to ESP32:', error);
        // Don't throw here, as the settings were applied locally successfully
      }
    }
    
    console.log('Settings applied successfully');
    return { success: true };
  } catch (error) {
    console.error('Apply settings error:', error);
    console.error('Error stack:', error.stack);
    throw new Error(`Failed to apply settings: ${error.message}`);
  }
});

ipcMain.handle('save-settings', async (event, settings) => {
  try {
    if (!settingsManager) {
      throw new Error('Settings manager not initialized');
    }
    
    const success = settingsManager.updateSettings(settings);
    
    // Apply settings that affect monitoring
    if (settings.updateInterval && systemMonitor && systemMonitor.isActive()) {
      try {
        systemMonitor.updateInterval(settings.updateInterval);
      } catch (error) {
        console.error('Failed to update monitoring interval:', error);
        // Don't throw - this shouldn't prevent other settings from applying
      }
    }
    
    // Send settings to ESP32 device if connected
    if (esp32SerialManager && esp32SerialManager.isConnected) {
      try {
        await esp32SerialManager.sendDisplaySettings(settings);
        console.log('Settings saved and sent to ESP32 device successfully');
      } catch (error) {
        console.error('Failed to send settings to ESP32:', error);
        // Don't throw here, as the settings were saved locally successfully
      }
    }
    
    return { success };
  } catch (error) {
    console.error('Save settings error:', error);
    throw error;
  }
});

ipcMain.handle('reset-settings', async () => {
  try {
    if (!settingsManager) {
      throw new Error('Settings manager not initialized');
    }
    
    const success = settingsManager.resetToDefaults();
    return { success };
  } catch (error) {
    console.error('Reset settings error:', error);
    throw error;
  }
});

// Skin Upload IPC Handlers
ipcMain.handle('upload-skin', async (event, { fileData, fileName, skinName, validateOnly = false }) => {
  const fs = require('fs').promises;
  const os = require('os');
  const path = require('path');
  
  let tempFilePath = null;
  
  try {
    if (!skinManager) {
      throw new Error('Skin manager not initialized');
    }
    
    if (!esp32SerialManager && !validateOnly) {
      throw new Error('ESP32 serial manager not initialized');
    }
    
    console.log(`📤 ${validateOnly ? 'Validating' : 'Uploading'} skin "${skinName}" from ${fileName}`);
    
    // Create temporary file from file data
    tempFilePath = path.join(os.tmpdir(), `bongo-upload-${Date.now()}-${fileName}`);
    await fs.writeFile(tempFilePath, Buffer.from(fileData));
    
    // Progress callback to send updates to renderer
    const progressCallback = (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('upload-progress', {
          percentage: progress.progress || 0,
          message: progress.message || 'Processing...',
          phase: progress.phase || 'unknown'
        });
      }
    };
    
    const result = await skinManager.uploadSkinFromZip(
      tempFilePath, 
      skinName, 
      esp32SerialManager, 
      validateOnly, 
      progressCallback
    );
    
    return { success: true, ...result };
    
  } catch (error) {
    console.error('Upload skin error:', error);
    return { success: false, error: error.message };
  } finally {
    // Cleanup temporary file
    if (tempFilePath) {
      try {
        await fs.unlink(tempFilePath);
      } catch (cleanupError) {
        console.warn('Failed to cleanup temp file:', cleanupError);
      }
    }
  }
});

// New Transfer File Upload IPC Handler
ipcMain.handle('upload-transfer-file', async (event, { transferData, fileName }) => {
  try {
    if (!esp32SerialManager || !esp32SerialManager.getConnectionStatus().isConnected) {
      throw new Error('ESP32 not connected. Please connect to device first.');
    }
    
    console.log(`📤 Uploading transfer file "${fileName}" for skin "${transferData.skin_name}"`);
    
    // Progress callback to send updates to renderer
    const progressCallback = (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('upload-progress', {
          percentage: progress.progress || 0,
          message: progress.message || 'Processing...',
          phase: progress.phase || 'uploading'
        });
      }
    };
    
    // Use the new simple transfer protocol
    const result = await uploadTransferToESP32(transferData, progressCallback);
    
    return { success: true, ...result };
    
  } catch (error) {
    console.error('Upload transfer file error:', error);
    return { success: false, error: error.message };
  }
});

/**
 * Simple transfer function using pre-processed chunks
 */
// Helper function to wait for ESP32 response using serial-data events
function waitForESP32Response(expectedText, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    let timeoutId;
    let responseBuffer = '';
    
    const cleanup = () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (eventEmitter) {
        eventEmitter.removeListener('serial-data', responseHandler);
      }
    };
    
    const responseHandler = (data) => {
      responseBuffer += data + '\n';
      console.log(`Waiting for "${expectedText}", received: ${data}`);
      
      if (data.includes(expectedText)) {
        cleanup();
        resolve(data);
      }
    };
    
    // Set timeout
    timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout waiting for "${expectedText}" after ${timeoutMs}ms. Buffer: ${responseBuffer}`));
    }, timeoutMs);
    
    // Listen for serial data events
    if (eventEmitter) {
      eventEmitter.on('serial-data', responseHandler);
    } else {
      cleanup();
      reject(new Error('EventEmitter not initialized'));
    }
  });
}

async function uploadTransferToESP32(transferData, progressCallback) {
  try {
    const skinName = transferData.skin_name;
    const totalChunks = transferData.total_chunks;
    let processedChunks = 0;
    
    if (progressCallback) {
      progressCallback({ progress: 0, message: `Starting upload of ${skinName}...`, phase: 'preparing' });
    }
    
    // Start upload session with manual response waiting
    await esp32SerialManager.sendCommand(`UPLOAD_START:${skinName}:${totalChunks}`);
    
    // Wait for SESSION_READY response manually  
    const sessionResponse = await waitForESP32Response('SESSION_READY', 10000);
    if (!sessionResponse || !sessionResponse.includes('SESSION_READY')) {
      // Check if it's a SESSION_FAILED response
      if (sessionResponse && sessionResponse.includes('SESSION_FAILED')) {
        throw new Error(`ESP32 storage error: Failed to create skin directory. This usually means:\n\n• Device storage is full\n• Filesystem is corrupted\n• Device needs to be reset\n\nTry:\n1. Reset the ESP32 device\n2. Clear all skins to free space\n3. Check device storage capacity`);
      }
      throw new Error(`Failed to start upload session. Expected SESSION_READY but got: ${sessionResponse || 'no response'}.\n\nPossible issues:\n• ESP32 connection lost\n• Device storage problems\n• Firmware compatibility issue`);
    }
    
    // Upload each file's chunks
    for (const [fileIndex, file] of transferData.files.entries()) {
      if (progressCallback) {
        progressCallback({ 
          progress: (processedChunks / totalChunks) * 100, 
          message: `Uploading ${file.filename}...`,
          phase: 'uploading'
        });
      }
      
      // Send file start command and wait for response
      await esp32SerialManager.sendCommand(`FILE_START:${file.filename}:${file.size}`);
      const fileResponse = await waitForESP32Response('READY', 3000);
      if (!fileResponse || !fileResponse.includes('READY')) {
        throw new Error(`Failed to start file ${file.filename}: ${fileResponse}`);
      }
      
      // Send all chunks for this file
      for (const chunk of file.chunks) {
        const command = `CHUNK:${chunk.sequence}:${chunk.data}`;
        
        // Send chunk and wait for ACK
        await esp32SerialManager.sendCommand(command);
        const response = await waitForESP32Response(`ACK:${chunk.sequence}`, 2000);
        
        // Validate ACK response
        const expectedAck = `ACK:${chunk.sequence}`;
        if (!response || !response.includes(expectedAck)) {
          if (response && response.includes('CHUNK_FAILED')) {
            throw new Error(`Chunk ${chunk.sequence} failed on ESP32: ${response}`);
          } else if (response && response.includes('ERROR')) {
            throw new Error(`ESP32 error on chunk ${chunk.sequence}: ${response}`);
          } else {
            throw new Error(`No ACK received for chunk ${chunk.sequence}. Got: ${response}`);
          }
        }
        
        processedChunks++;
        
        // Update progress every 10 chunks for smoother progress bar
        if (processedChunks % 10 === 0 && progressCallback) {
          const progressPercent = Math.round((processedChunks / totalChunks) * 90); // Reserve 10% for completion
          progressCallback({ 
            progress: progressPercent, 
            message: `Uploading... ${processedChunks}/${totalChunks} chunks (${progressPercent}%)`,
            phase: 'uploading'
          });
        }
      }
      
      // Send file end command and wait for response
      await esp32SerialManager.sendCommand(`FILE_END:${file.filename}`);
      const endResponse = await waitForESP32Response('COMPLETE', 3000);
      if (!endResponse || !endResponse.includes('COMPLETE')) {
        throw new Error(`Failed to complete file ${file.filename}: ${endResponse}`);
      }
      
      // Update progress after each file
      if (progressCallback) {
        const fileProgress = Math.round(((fileIndex + 1) / transferData.files.length) * 85); // 85% for file upload
        progressCallback({ 
          progress: fileProgress, 
          message: `Completed file ${fileIndex + 1}/${transferData.files.length}...`,
          phase: 'uploading'
        });
      }
    }
    
    // Finalizing upload
    if (progressCallback) {
      progressCallback({ progress: 95, message: `Finalizing upload...`, phase: 'finalizing' });
    }
    
    // Finish upload session and wait for response
    await esp32SerialManager.sendCommand(`UPLOAD_END:${skinName}`);
    const sessionEndResponse = await waitForESP32Response('SESSION_COMPLETE', 3000);
    if (!sessionEndResponse || !sessionEndResponse.includes('SESSION_COMPLETE')) {
      throw new Error(`Failed to complete upload session: ${sessionEndResponse}`);
    }
    
    if (progressCallback) {
      progressCallback({ progress: 100, message: `Upload complete! Skin "${skinName}" ready.`, phase: 'completed' });
    }
    
    console.log(`✅ Transfer upload completed for skin: ${skinName}`);
    return { message: `Skin "${skinName}" uploaded successfully` };
    
  } catch (error) {
    console.error('Transfer upload failed:', error);
    throw error;
  }
}

ipcMain.handle('get-uploaded-skins', async () => {
  try {
    if (!esp32SerialManager || !esp32SerialManager.getConnectionStatus().isConnected) {
      return []; // Return empty if not connected
    }
    
    // Send command to get skin list from ESP32
    await esp32SerialManager.sendCommand('SKIN_LIST');
    
    // Wait for the complete skin list response
    const skinList = [];
    let timeoutCount = 0;
    const maxTimeouts = 10; // 3 seconds total
    
    // Collect responses until we get SKIN_LIST_END
    while (timeoutCount < maxTimeouts) {
      try {
        const response = await waitForESP32Response('SKIN_', 300); // Wait for any SKIN_ response
        console.log('📋 Skin list response:', response);
        
        if (response.includes('SKIN_LIST_END')) {
          console.log('📋 Skin list collection complete');
          break;
        }
        
        // Parse any SKIN_AVAILABLE lines we've collected
        if (response.startsWith('SKIN_AVAILABLE:')) {
          const skinName = response.substring('SKIN_AVAILABLE:'.length).trim();
          if (skinName && !skinList.find(s => s.name === skinName)) {
            console.log('📋 Found skin:', skinName);
            skinList.push({
              name: skinName,
              displayName: skinName,
              status: 'Uploaded skin',
              current: false
            });
          }
        }
        
      } catch (error) {
        timeoutCount++;
        console.log(`📋 Skin list timeout ${timeoutCount}/${maxTimeouts}`);
        if (timeoutCount >= maxTimeouts) {
          console.log('⚠️ Skin list collection timeout, using what we have');
          break;
        }
      }
    }
    
    console.log('Found uploaded skins:', skinList);
    return skinList;
    
  } catch (error) {
    console.error('Get uploaded skins error:', error);
    return [];
  }
});

ipcMain.handle('get-available-skins', async () => {
  try {
    const skins = [
      { name: 'stock', displayName: 'Stock (Default)', current: true, status: 'Built-in sprites' }
    ];
    
    // TODO: Add logic to get uploaded skins from ESP32
    
    return skins;
    
  } catch (error) {
    console.error('Get available skins error:', error);
    return [{ name: 'stock', displayName: 'Stock (Default)', current: true, status: 'Built-in sprites' }];
  }
});

ipcMain.handle('apply-skin', async (event, skinName) => {
  try {
    if (!esp32SerialManager || !esp32SerialManager.getConnectionStatus().isConnected) {
      throw new Error('ESP32 not connected');
    }
    
    if (skinName === 'stock') {
      await esp32SerialManager.sendCommand('SKIN_LOAD_STOCK');
      const response = await waitForESP32Response('SKIN_LOADED', 5000);
      if (!response.includes('SKIN_LOADED')) {
        throw new Error(`Failed to load stock skin: ${response}`);
      }
    } else {
      await esp32SerialManager.sendCommand(`SKIN_LOAD:${skinName}`);
      const response = await waitForESP32Response('SKIN_LOADED', 5000);
      if (!response.includes('SKIN_LOADED')) {
        throw new Error(`Failed to load skin ${skinName}: ${response}`);
      }
    }
    
    console.log(`✅ Successfully applied skin: ${skinName}`);
    return { success: true };
    
  } catch (error) {
    console.error('Apply skin error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('reset-to-stock', async () => {
  try {
    if (!esp32SerialManager || !esp32SerialManager.getConnectionStatus().isConnected) {
      throw new Error('ESP32 not connected');
    }
    
    await esp32SerialManager.sendCommand('SKIN_LOAD_STOCK');
    return { success: true };
    
  } catch (error) {
    console.error('Reset to stock error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('clear-all-skins', async () => {
  try {
    if (!esp32SerialManager || !esp32SerialManager.getConnectionStatus().isConnected) {
      throw new Error('ESP32 not connected');
    }
    
    await esp32SerialManager.sendCommand('SKIN_CLEAR_FS');
    return { success: true };
    
  } catch (error) {
    console.error('Clear all skins error:', error);
    return { success: false, error: error.message };
  }
});

// Handle skin preview path
ipcMain.handle('get-skin-preview', async (event, skinName) => {
  try {
    const previewPath = await skinManager.getSkinPreviewPath(skinName);
    return { success: true, previewPath };
  } catch (error) {
    console.error('Failed to get skin preview:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('load-skin', async (event, skinName) => {
  try {
    if (!esp32SerialManager || !esp32SerialManager.getConnectionStatus().isConnected) {
      throw new Error('ESP32 not connected');
    }
    
    await esp32SerialManager.sendCommand(`SKIN_LOAD:${skinName}`);
    return { success: true };
    
  } catch (error) {
    console.error('Load skin error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('delete-skin', async (event, skinName) => {
  try {
    if (!esp32SerialManager || !esp32SerialManager.getConnectionStatus().isConnected) {
      throw new Error('ESP32 not connected');
    }
    
    // TODO: Implement skin deletion command on ESP32
    // For now, just return success
    return { success: true };
    
  } catch (error) {
    console.error('Delete skin error:', error);
    return { success: false, error: error.message };
  }
});

// Cleanup on app quit
app.on('before-quit', async () => {
  isQuitting = true;
  
  try {
    // Stop all monitoring
    if (systemMonitor && systemMonitor.isActive()) {
      systemMonitor.stopMonitoring();
    }
    
    if (keyboardMonitor && keyboardMonitor.isActive()) {
      await keyboardMonitor.stopMonitoring();
    }
    
    // Disconnect ESP32
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      await esp32SerialManager.disconnect();
    }
    
    console.log('App cleanup completed');
  } catch (error) {
    console.error('Error during app cleanup:', error);
  }
});