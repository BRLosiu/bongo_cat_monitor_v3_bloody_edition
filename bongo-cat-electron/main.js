const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const { EventEmitter } = require('events');
const { spawn, execFile } = require('child_process');
const fs = require('fs');

const isWindows = process.platform === 'win32';

// EVENT CONSTANTS - Fix potential event name mismatches
const EVT_ENHANCED_STATS = 'enhanced-stats';
const EVT_SYSTEM_STATS = 'system-stats';

// Import our custom modules
const SettingsManager = require('./src/settings');
const ESP32SerialManager = require('./src/serial');
const SystemMonitor = require('./src/system-monitor');
const KeyboardMonitor = require('./src/keyboard-monitor');
// SkinManager removed in stock-only mode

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
// skinManager removed in stock-only mode

// Global stats configuration (LHM integration - removing storage/network)
let currentStatsConfig = isWindows ? ['cpu', 'cpu_temp', 'memory', 'gpu', 'gpu_temp'] : ['cpu', 'memory'];

let lastKeyboardPermissionStatus = {
  state: 'unknown',
  reason: null,
  error: null,
  platform: process.platform
};
let lastWpmSent = -1;
let lastWpmSentTime = 0;

// LHM (LibreHardwareMonitor) Configuration
const LHM_NAMESPACES = ['root\\LibreHardwareMonitor', 'root\\OpenHardwareMonitor'];
const LHM_CONFIG = {
  enabled: isWindows,                  // Feature flag to enable/disable LHM
  bundledExePath: null,                // Will be set to bundled LHM exe path
  autoStart: true,                     // Auto-start LHM if not running
  terminateOnQuit: false,              // Leave LHM running on app quit (default)
  wmiNamespaces: LHM_NAMESPACES,
  healthCheckTimeoutMs: 3000,          // Timeout for WMI health check
  startupTimeoutMs: 5000,              // Timeout for LHM startup
  debugMode: false                     // Reduced debug output for better performance
};
let activeLhmNamespace = LHM_CONFIG.wmiNamespaces[0];

// LHM Process State
let lhmProcessManager = {
  isRunning: false,
  isAvailable: false,
  childProcess: null,
  lastHealthCheck: 0,
  consecutiveFailures: 0,
  maxFailures: 5
};

// Monitoring state
let monitoringActive = false;
// Global upload state to throttle other traffic during transfers
let uploadActive = false;

// Development mode indicator
if (isDev) {
  console.log('Running in development mode');
}

// Skin tier configuration
const SKIN_TIERS = {
  1: ['stock', 'demon'],
  2: ['stock', 'demon', 'siamese'],
  3: ['stock', 'demon', 'siamese', 'cyber']
};

const SKIN_PASSWORDS = {
  ch0nky: 2,
  gig4cat: 3
};

function clampTier(tier) {
  if (typeof tier !== 'number' || Number.isNaN(tier)) return 1;
  if (tier < 1) return 1;
  if (tier > 3) return 3;
  return Math.floor(tier);
}

function getAllowedSkinsForTier(tier) {
  const clamped = clampTier(tier);
  return SKIN_TIERS[clamped] || SKIN_TIERS[1];
}

function normalizeSkinName(skin) {
  return (skin || '').toString().trim().toLowerCase();
}

function sanitizeSkinForCurrentTier(requestedSkin) {
  const normalized = normalizeSkinName(requestedSkin);
  const tier = settingsManager?.getSkinTier?.() || 1;
  const allowed = getAllowedSkinsForTier(tier);
  if (!normalized || normalized === 'stock' || normalized === 'off') {
    return 'stock';
  }
  return allowed.includes(normalized) ? normalized : null;
}

function createWindow() {
  // Create the browser window
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 960,
    minHeight: 640,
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
    if (process.platform === 'win32') {
      mainWindow.maximize();
    } else {
      mainWindow.center();
    }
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
    if (keyboardMonitor?.getPermissionStatus) {
      lastKeyboardPermissionStatus = keyboardMonitor.getPermissionStatus();
    }
    
    // Set up event forwarding to renderer
    setupEventForwarding();
    
    console.log('All modules initialized successfully');
  } catch (error) {
    console.error('Failed to initialize modules:', error);
  }
}

// Setup event forwarding from modules to renderer
function setupEventForwarding() {
  eventEmitter.on('connection-change', async (data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('connection-change', data);
    }

    // On connect, apply saved appearance (skin + element)
    try {
      const isConnected = data && (data.connected === true || esp32SerialManager?.getConnectionStatus()?.isConnected);
      if (isConnected && settingsManager) {
        const appearance = settingsManager.get('appearance', { skin: 'stock', element: '', rememberOnStartup: true });
        if (appearance.rememberOnStartup) {
          const allowedSkin = sanitizeSkinForCurrentTier(appearance.skin) || 'stock';
          if (allowedSkin === 'stock' || allowedSkin === 'off') {
            await esp32SerialManager?.sendCommand('SKIN:STOCK', 'high');
          } else {
            if (allowedSkin !== normalizeSkinName(appearance.skin)) {
              console.warn(`Requested skin '${appearance.skin}' not allowed for current tier. Falling back to '${allowedSkin}'.`);
            }
            await esp32SerialManager?.sendCommand(`SKIN:${allowedSkin}`, 'high');
          }
          const elementName = (appearance.element || '').trim();
          const normalizedElement = elementName.toLowerCase();
          if (normalizedElement) {
            await esp32SerialManager?.sendCommand(`ELEMENT:${normalizedElement}`, 'high');
          } else {
            // Ensure overlay is cleared if empty element
            await esp32SerialManager?.sendCommand('ELEMENT:OFF', 'high');
          }
        }
      }
    } catch (e) {
      console.error('Failed to auto-apply appearance on connect:', e);
    }
  });
  
  // Enhanced stats handler for new dynamic system
  let lastSystemStats = { cpu: 0, memory: 0 };
  let lastEnhancedStats = null;
  let lastTypingStats = { wpm: 0, isActive: false };
  // lastTypingStats initialized for animation system
  
  eventEmitter.on('system-stats', (stats) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('system-stats', stats);
    }
    
    // Cache system stats for combined sending
    lastSystemStats = stats;
  });
  
  // Startup verification
  setTimeout(() => {
    console.log('📊 Event system ready with listeners:', Object.keys(eventEmitter._events || {}).length);
  }, 1000);

  // Handle enhanced stats from the new system monitor
  eventEmitter.on(EVT_ENHANCED_STATS, (stats) => {
    
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('enhanced-stats', stats);
    }
    
    // Cache enhanced stats for ESP32 sending
    lastEnhancedStats = stats;
    
      // STATS ONLY - No animation commands (animations now driven by keypress events only)
      if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
        console.log('📊 Sending stats only (no animations) via original ESP32 commands');
        sendEnhancedStatsToESP32(stats);
      } else {
        console.log('📊 ESP32 NOT CONNECTED - stats not sent');
      }
  });
  
  eventEmitter.on('typing-stats', (stats) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('typing-stats', stats);
    }
    
    // Cache typing stats for combined sending
    lastTypingStats = stats;

    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      const now = Date.now();
      const wpmRounded = Math.max(0, Math.round(stats?.wpm || 0));
      const shouldSend =
        !Number.isNaN(wpmRounded) &&
        (wpmRounded !== lastWpmSent || (now - lastWpmSentTime) > 1000);

      if (shouldSend) {
        esp32SerialManager.sendCommand(`WPM:${wpmRounded}`);
        lastWpmSent = wpmRounded;
        lastWpmSentTime = now;
      }
    }
  });

  // CONTINUOUS TYPING EFFECTS: Handle 5-second threshold for click effects
  eventEmitter.on('typing-effects', (effectData) => {
    if (uploadActive) return;
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      if (effectData.action === 'enable') {
        // Use new keypress-compatible command for effects
        esp32SerialManager.sendCommand('KEYPRESS_EFFECTS_ON', 'high');
        console.log('✨ Enabled typing effects after 5 seconds of continuous typing');
      } else if (effectData.action === 'disable') {
        // Return to normal typing state
        esp32SerialManager.sendCommand('KEYPRESS_EFFECTS_OFF', 'high');
        console.log('✨ Disabled typing effects - returned to normal');
      }
    } else {
      console.log('✨ Effects command not sent - ESP32 not connected');
    }
  });

  // CONTINUOUS TYPING HAPPY FACE: Handle 10-second threshold for happy face
  eventEmitter.on('typing-happy-face', (happyData) => {
    if (uploadActive) return;
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      if (happyData.action === 'enable') {
        // Use new keypress-compatible command for happy face + effects
        esp32SerialManager.sendCommand('KEYPRESS_HAPPY_ON', 'high');
        console.log('😊 Enabled happy face after 10 seconds of continuous typing');
      } else if (happyData.action === 'disable') {
        // Disable happy face + effects
        esp32SerialManager.sendCommand('KEYPRESS_HAPPY_OFF', 'high');
        console.log('😊 Disabled happy face - returned to normal');
      }
    } else {
      console.log('😊 Happy face command not sent - ESP32 not connected');
    }
  });

  // KEYPRESS-DRIVEN ANIMATION: Listen for animation frame events
  eventEmitter.on('animation-frame', (frameData) => {
    if (uploadActive) return;
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      sendAnimationFrame(frameData, frameData.isIdle || false);
    }
  });
  
  eventEmitter.on('keyboard-permission-required', (status) => {
    lastKeyboardPermissionStatus = { ...status };
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('keyboard-permission-required', status);
    }
  });
  
  // Handle keyboard fallback notifications
  eventEmitter.on('keyboard-fallback', (data) => {
    console.log('⚠️ Keyboard monitoring fallback mode enabled');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('keyboard-fallback', data);
    }
  });
  
  // OLD ANIMATION SYSTEM DISABLED - Using pure keypress-driven animations only
  // setInterval(() => {
  //   if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
  //     // Send WPM for display purposes only (animations handled by keypress events)
  //     const wpm = Math.round(lastTypingStats.wpm || 0);
  //     esp32SerialManager.sendCommand(`WPM:${wpm}`, 'low'); // Lower priority since display-only
  //   }
  // }, 1000); // DISABLED: WPM display updates interfering with keypress animations
  
  // Track last sent configuration to avoid flooding ESP32
  let lastSentConfig = '';
  
  // Function to send enhanced stats to ESP32 using dynamic protocol
  function sendEnhancedStatsToESP32(stats) {
    
    try {

      
      // Send configuration ONLY when it actually changes
      const configString = currentStatsConfig.join(',');
      if (configString !== lastSentConfig) {
        esp32SerialManager.sendCommand(`STATS_CONFIG:${configString}`);
        lastSentConfig = configString;
        console.log('📡 Sent new STATS_CONFIG to ESP32:', configString);
      }
      
      // Prepare stat values in the order of configuration
      const values = currentStatsConfig.map(statType => {
        let value = 0;
        switch(statType) {
          case 'cpu':
            value = Math.round(stats.cpu?.usage || 0);
            break;
          case 'cpu_temp':
            value = Math.round(stats.cpu?.temperature || 0);
            break;
          case 'memory':
          case 'ram':
            value = Math.round(stats.memory?.usage || 0);
            break;
          case 'gpu':
            value = Math.round(stats.gpu?.usage || 0);
            break;
          case 'gpu_temp':
            value = Math.round(stats.gpu?.temperature || 0);
            break;
          // Removed storage, network, and uptime cases - not used in LHM 5-metric configuration
          default:
            value = 0;
        }
        // DEBUG: Log each stat extraction

        return value;
      });
      
      // Send data only if no upload is active
      if (!uploadActive) {
        const dataString = values.join(',');
        esp32SerialManager.sendCommand(`STATS_DATA:${dataString}`);
      }
      
    } catch (error) {
      console.error('❌ Failed to send enhanced stats to ESP32:', error);
    }
  }

  // SINGLE PAW TAP: One keypress = immediate paw down + paw up sequence
  function sendAnimationFrame(frameData, isIdle = false) {
    try {
      if (isIdle || frameData.frame === 'IDLE') {
        // Just send idle command
        esp32SerialManager.sendCommand('PAW_IDLE', 'high');
        console.log(`🎬 IDLE: Both paws up`);
        return;
      }

      if (frameData.action === 'single_tap') {
        // Send immediate paw tap sequence: paw down then paw up
        const frame = frameData.frame;
        let pawDownCommand, pawDownMsg;
        
        switch(frame) {
          case 'LEFT_PAW':
            pawDownCommand = 'PAW_FRAME:0'; // Left paw down
            pawDownMsg = 'LEFT PAW';
            break;
          case 'RIGHT_PAW':
            pawDownCommand = 'PAW_FRAME:2'; // Right paw down
            pawDownMsg = 'RIGHT PAW';
            break;
        }
        
        // Send paw down immediately
        esp32SerialManager.sendCommand(pawDownCommand, 'high');
        console.log(`🎬 ${pawDownMsg} TAP: Down`);
        
        // Send paw up after a brief visible delay (makes tap visible)
        setTimeout(() => {
          esp32SerialManager.sendCommand('PAW_FRAME:1', 'high'); // Both paws up
          console.log(`🎬 ${pawDownMsg} TAP: Up (complete)`);
        }, 200); // 200ms delay for more visible tap
      }
      
    } catch (error) {
      console.error('❌ Failed to send animation frame:', error);
    }
  }
  
  // Auto-start monitoring when app is ready
  setTimeout(async () => {
    try {
      console.log('🚀 Auto-starting system monitoring...');
      if (systemMonitor) {
        const result = await systemMonitor.startMonitoring(2000); // 2000ms intervals for better performance
        console.log('✅ System monitoring result:', result);
        console.log('📊 System monitor isMonitoring:', systemMonitor.isActive());
        
        // Force an immediate stats update
        const initialStats = await systemMonitor.getCurrentStats();
        console.log('📊 Initial system stats:', initialStats);
        
        // Test if it's actually working
        setTimeout(async () => {
          try {
            const testStats = await systemMonitor.getCurrentStats();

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

// ===== LHM (LibreHardwareMonitor) Process Management =====

/**
 * Check if LHM is available via WMI namespace
 */
async function checkLHMAvailability() {
  for (const namespace of LHM_CONFIG.wmiNamespaces) {
    const available = await new Promise((resolve) => {
      const psScript = `
        try {
          # Check if LHM process is running
          $process = Get-Process -Name "LibreHardwareMonitor" -ErrorAction Stop
          
          # Check if WMI data is available
          $sensors = Get-WmiObject -Namespace "${namespace}" -Class Sensor -ErrorAction Stop | Select-Object -First 1
          
          if ($sensors) {
            Write-Output "available"
          } else {
            Write-Output "unavailable"
          }
        } catch {
          Write-Output "unavailable"
        }
      `;
      
      execFile('powershell', ['-NoProfile', '-Command', psScript], {
        windowsHide: true,
        timeout: LHM_CONFIG.healthCheckTimeoutMs
      }, (error, stdout, stderr) => {
        const isAvailable = stdout && stdout.trim() === 'available';
        if (LHM_CONFIG.debugMode) {
          console.log(`🔍 LHM availability check for ${namespace}:`, isAvailable ? 'AVAILABLE' : 'UNAVAILABLE');
          console.log('🔍 LHM check stdout:', stdout?.trim() || '[empty]');
          if (error) console.log('🔍 LHM check error:', error.message);
        }
        resolve(isAvailable);
      });
    });

    if (available) {
      activeLhmNamespace = namespace;
      return true;
    }
  }

  return false;
}

/**
 * Start LHM if needed and available
 */
async function startLHMIfNeeded() {
  try {
    // Check if LHM is already running
    const isAvailable = await checkLHMAvailability();
    if (isAvailable) {
      console.log('✅ LHM already running and available');
      lhmProcessManager.isAvailable = true;
      lhmProcessManager.isRunning = true;
      return true;
    }
    
    // Determine bundled LHM path (packaged uses resourcesPath, dev uses build/)
    const base = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build');
    const lhmPath = path.join(base, 'LibreHardwareMonitor', 'LibreHardwareMonitor.exe');
    
    if (LHM_CONFIG.debugMode) {
      console.log('🔍 LHM path resolution:', { resourcesPath, lhmPath, isDev: !process.resourcesPath });
    }
    
    // Check if bundled LHM exists
    if (!fs.existsSync(lhmPath)) {
      console.warn('⚠️ LHM not bundled at:', lhmPath);
      console.warn('⚠️ User must install LHM manually for temperature/GPU monitoring');
      return false;
    }
    
    console.log('🚀 Starting bundled LHM:', lhmPath);
    
    // Spawn LHM process
    const lhmProcess = spawn(lhmPath, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    
    lhmProcess.on('error', (error) => {
      console.error('❌ LHM process error:', error);
      lhmProcessManager.isRunning = false;
    });
    
    lhmProcess.on('exit', (code) => {
      console.log('ℹ️ LHM process exited with code:', code);
      lhmProcessManager.isRunning = false;
      lhmProcessManager.childProcess = null;
    });
    
    // Store reference if we should terminate on quit
    if (LHM_CONFIG.terminateOnQuit) {
      lhmProcessManager.childProcess = lhmProcess;
    } else {
      lhmProcess.unref(); // Allow app to exit without waiting for LHM
    }
    
    lhmProcessManager.isRunning = true;
    
    // Wait for LHM to initialize
    console.log('⏳ Waiting for LHM to initialize...');
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const isNowAvailable = await checkLHMAvailability();
      if (isNowAvailable) {
        console.log('✅ LHM started and sensors available');
        lhmProcessManager.isAvailable = true;
        return true;
      }
    }
    
    console.warn('⚠️ LHM started but sensors not available within timeout');
    return false;
    
  } catch (error) {
    console.error('❌ Failed to start LHM:', error);
    return false;
  }
}

/**
 * Stop LHM if we started it
 */
async function stopLHMIfWeStartedIt() {
  if (LHM_CONFIG.terminateOnQuit && lhmProcessManager.childProcess) {
    try {
      console.log('🛑 Terminating LHM process...');
      // Use SIGINT for cross-platform compatibility (SIGTERM is problematic on Windows)
      lhmProcessManager.childProcess.kill('SIGINT');
      lhmProcessManager.childProcess = null;
      lhmProcessManager.isRunning = false;
      lhmProcessManager.isAvailable = false;
    } catch (error) {
      console.error('❌ Failed to terminate LHM:', error);
    }
  } else {
    console.log('ℹ️ Leaving LHM running as configured');
  }
}

/**
 * Initialize LHM integration
 */
async function initializeLHM() {
  try {
    console.log('🔧 Initializing LHM integration...');
    
    if (!LHM_CONFIG.autoStart) {
      console.log('ℹ️ LHM auto-start disabled, checking availability only');
      lhmProcessManager.isAvailable = await checkLHMAvailability();
      return;
    }
    
    const success = await startLHMIfNeeded();
    if (success) {
      console.log('✅ LHM integration initialized successfully');
    } else {
      console.log('⚠️ LHM integration failed - will use systeminformation fallback');
    }
    
  } catch (error) {
    console.error('❌ LHM initialization error:', error);
    lhmProcessManager.isAvailable = false;
  }
}

// App event handlers
app.whenReady().then(async () => {
  // Elevate entire app on Windows for reliable sensors
  if (process.platform === 'win32') {
    try {
      const isAdmin = await new Promise((resolve) => {
        execFile('powershell', ['-NoProfile','-Command', '([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'], { windowsHide: true }, (e, stdout) => {
          resolve(((stdout || '').toString().trim().toLowerCase()) === 'true');
        });
      });
      if (!isAdmin) {
        const args = process.argv.slice(1).join(' ');
        const exe = process.execPath;
        execFile('powershell', ['-NoProfile','-Command', `Start-Process -Verb RunAs -FilePath '${exe.replace(/'/g, "''")}' -ArgumentList '${args.replace(/'/g, "''")}'`], { windowsHide: true });
        return app.quit();
      }
    } catch (e) {
      console.error('Elevation check failed:', e);
    }
  }
  // Initialize LHM before other modules if enabled
  if (LHM_CONFIG.enabled && process.platform === 'win32') {
    await initializeLHM();
  }
  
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
app.on('before-quit', async () => {
  isQuitting = true;
  
  // Stop LHM if we started it
  if (LHM_CONFIG.enabled && process.platform === 'win32') {
    await stopLHMIfWeStartedIt();
  }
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

ipcMain.handle('sync-time-now', async (_event, timeString) => {
  try {
    if (!esp32SerialManager) {
      throw new Error('Serial manager not initialized');
    }

    const { isConnected } = esp32SerialManager.getConnectionStatus();
    if (!isConnected) {
      return { success: false, error: 'ESP32 not connected' };
    }

    if (typeof timeString === 'string' && timeString.length === 5 && timeString.includes(':')) {
      await esp32SerialManager.sendCommand(`TIME:${timeString}`);
    } else {
      await esp32SerialManager.sendTimeUpdate();
    }

    return { success: true };
  } catch (error) {
    console.error('Sync time error:', error);
    return { success: false, error: error.message };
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

ipcMain.handle('get-keyboard-permission-status', async () => {
  return lastKeyboardPermissionStatus;
});

ipcMain.handle('retry-keyboard-monitoring', async () => {
  try {
    if (!keyboardMonitor || typeof keyboardMonitor.retryMonitoring !== 'function') {
      throw new Error('Keyboard monitor not initialized');
    }
    return await keyboardMonitor.retryMonitoring();
  } catch (error) {
    console.error('Retry keyboard monitoring error:', error);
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

// Appearance (attire) IPC handlers
ipcMain.handle('apply-appearance', async (event, appearance) => {
  try {
    if (!esp32SerialManager) throw new Error('Serial manager not initialized');
    const conn = esp32SerialManager.getConnectionStatus();
    if (!conn || !conn.isConnected) return { success: false, error: 'ESP32 not connected' };

    const requestedSkin = appearance?.skin || 'stock';
    const allowedSkin = sanitizeSkinForCurrentTier(requestedSkin);
    if (allowedSkin === null) {
      return { success: false, error: 'Skin locked for your tier' };
    }
    const element = (appearance?.element || '').trim().toLowerCase();

    if (allowedSkin === 'stock' || allowedSkin === 'off') {
      await esp32SerialManager.sendCommand('SKIN:STOCK', 'high');
    } else {
      await esp32SerialManager.sendCommand(`SKIN:${allowedSkin}`, 'high');
    }

    if (!element) {
      await esp32SerialManager.sendCommand('ELEMENT:OFF', 'high');
    } else {
      await esp32SerialManager.sendCommand(`ELEMENT:${element}`, 'high');
    }
    return { success: true };
  } catch (error) {
    console.error('apply-appearance error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('save-appearance', async (event, appearance) => {
  try {
    if (!settingsManager) throw new Error('Settings manager not initialized');
    const requestedSkin = appearance?.skin || 'stock';
    const allowedSkin = sanitizeSkinForCurrentTier(requestedSkin) || 'stock';
    const element = (appearance?.element || '').trim().toLowerCase();
    settingsManager.set('appearance', {
      skin: allowedSkin,
      element,
      rememberOnStartup: appearance?.rememberOnStartup !== false
    });
    return {
      success: true,
      skin: allowedSkin,
      downgraded: normalizeSkinName(requestedSkin) !== allowedSkin
    };
  } catch (error) {
    console.error('save-appearance error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-appearance', async () => {
  try {
    if (!settingsManager) throw new Error('Settings manager not initialized');
    return settingsManager.get('appearance', { skin: 'stock', element: '', rememberOnStartup: true });
  } catch (error) {
    console.error('get-appearance error:', error);
    return { skin: 'stock', element: '', rememberOnStartup: true };
  }
});

ipcMain.handle('get-skin-access', async () => {
  try {
    if (!settingsManager) throw new Error('Settings manager not initialized');
    const tier = settingsManager.getSkinTier();
    return {
      success: true,
      tier,
      allowedSkins: getAllowedSkinsForTier(tier),
      maxTier: 3
    };
  } catch (error) {
    console.error('get-skin-access error:', error);
    return {
      success: false,
      tier: 1,
      allowedSkins: getAllowedSkinsForTier(1),
      maxTier: 3,
      error: error.message
    };
  }
});

ipcMain.handle('unlock-skin-tier', async (event, password) => {
  try {
    if (!settingsManager) throw new Error('Settings manager not initialized');
    const normalized = (password || '').toString().trim().toLowerCase();
    const desiredTier = SKIN_PASSWORDS[normalized];
    if (!desiredTier) {
      return { success: false, error: 'Invalid password' };
    }
    const currentTier = settingsManager.getSkinTier();
    if (desiredTier > currentTier) {
      settingsManager.setSkinTier(desiredTier);
    }
    const newTier = settingsManager.getSkinTier();
    return {
      success: true,
      tier: newTier,
      allowedSkins: getAllowedSkinsForTier(newTier),
      maxTier: 3,
      upgraded: newTier > currentTier
    };
  } catch (error) {
    console.error('unlock-skin-tier error:', error);
    return { success: false, error: error.message };
  }
});

// Enhanced Settings Handler for Dynamic Stats
ipcMain.handle('apply-enhanced-settings', async (event, settings) => {
  try {
    console.log('🎛️ Applying enhanced settings received');
    
    const brightness =
      typeof settings?.brightness === 'number'
        ? Math.min(100, Math.max(0, Math.round(settings.brightness)))
        : null;
    const autoDimTimeout =
      typeof settings?.autoDimTimeout === 'number'
        ? Math.min(240, Math.max(0, Math.round(settings.autoDimTimeout)))
        : null;
    const persistSettings = settings?.persist === true;

    // Update stats configuration
    if (settings.selectedStats && Array.isArray(settings.selectedStats)) {
      const oldConfig = [...currentStatsConfig];
      currentStatsConfig = settings.selectedStats;
      console.log('📊 Stats config changed from', oldConfig, 'to', currentStatsConfig);
      
      // Send configuration to ESP32 if connected
      if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
        const configString = currentStatsConfig.join(',');
        console.log('📡 Sending STATS_CONFIG to ESP32:', configString);
        
        try {
          await esp32SerialManager.sendCommand(`STATS_CONFIG:${configString}`);
          console.log('✅ Successfully sent stats configuration to ESP32');
          
          // Immediately send current stats if available
          if (lastEnhancedStats && currentStatsConfig.length > 0) {
            console.log('📊 Immediately sending current enhanced stats...');
            sendEnhancedStatsToESP32(lastEnhancedStats);
          }
        } catch (error) {
          console.error('❌ Failed to send STATS_CONFIG to ESP32:', error);
        }
      } else {
        console.log('⚠️ ESP32 not connected - stats configuration will be sent when connected');
        console.log('🔍 Connection status:', esp32SerialManager?.getConnectionStatus());
      }
    }
    
    // Apply basic display settings
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      if (settings.showWpm !== undefined) {
        await esp32SerialManager.sendCommand(`DISPLAY_WPM:${settings.showWpm ? 'ON' : 'OFF'}`);
      }
      if (settings.showTime !== undefined) {
        await esp32SerialManager.sendCommand(`DISPLAY_TIME:${settings.showTime ? 'ON' : 'OFF'}`);
      }
      if (settings.timeFormat !== undefined) {
        await esp32SerialManager.sendCommand(`TIME_FORMAT:${settings.timeFormat}`);
      }
      if (settings.sleepTimeout !== undefined) {
        await esp32SerialManager.sendCommand(`SLEEP_TIMEOUT:${settings.sleepTimeout}`);
      }
      if (brightness !== null) {
        await esp32SerialManager.sendCommand(`BRIGHTNESS:${brightness}%`);
      }
      if (autoDimTimeout !== null) {
        const timeoutValue = autoDimTimeout === 0 ? 'OFF' : String(autoDimTimeout);
        await esp32SerialManager.sendCommand(`BRIGHTNESS_DIM_TIMEOUT:${timeoutValue}`);
      }
    }
    
    if (persistSettings && settingsManager) {
      if (brightness !== null) {
        settingsManager.set('displayBrightness', brightness);
      }
      if (autoDimTimeout !== null) {
        settingsManager.set('autoDimTimeout', autoDimTimeout);
      }
    }

    if (persistSettings && esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      await esp32SerialManager.sendCommand('SAVE_SETTINGS');
    }
    
    return { success: true };
  } catch (error) {
    console.error('❌ Failed to apply enhanced settings:', error);
    return { success: false, error: error.message };
  }
});

// LHM Status Handler
ipcMain.handle('get-lhm-status', async (event) => {
  try {
    return {
      isAvailable: lhmProcessManager.isAvailable,
      isRunning: lhmProcessManager.isRunning,
      consecutiveFailures: lhmProcessManager.consecutiveFailures,
      namespace: activeLhmNamespace
    };
  } catch (error) {
    console.error('Get LHM status error:', error);
    return {
      isAvailable: false,
      isRunning: false,
      consecutiveFailures: 999,
      namespace: null
    };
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