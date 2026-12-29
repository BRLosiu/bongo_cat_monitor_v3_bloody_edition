const { app, BrowserWindow, dialog, ipcMain, Menu, Tray, nativeImage, screen } = require('electron');
const path = require('path');
const { EventEmitter } = require('events');
const { execFile } = require('child_process');

const isWindows = process.platform === 'win32';

// EVENT CONSTANTS - Fix potential event name mismatches
const EVT_ENHANCED_STATS = 'enhanced-stats';

// Import our custom modules
const SettingsManager = require('./src/settings');
const ESP32SerialManager = require('./src/serial');
const SystemMonitor = require('./src/system-monitor');
const SensorReader = require('./src/sensor-reader');
const ProcessorDriver = require('./src/processor-driver');
const LegacyCat = require('./src/legacy-cat');
const Store = require('electron-store');
const { OutfitStore, PREFIX: OWN_OUTFIT } = require('./src/outfit-store');
const OutfitSender = require('./src/outfit-sender');
const { findExtraOutfit, findRedrawnOutfit, PREFIX: EXTRA_OUTFIT } = require('./src/extra-outfits');
const { PETS_SINCE, PET_COLORS_SINCE, normalizePet, normalizePetColor, petColorFor } = require('./src/pets');
const KeyboardMonitor = require('./src/keyboard-monitor');
const PawTapper = require('./src/paw-tapper');
const { AutoConnector } = require('./src/auto-connect');
const { CatUpdater } = require('./src/cat-updater');
const { TypingLog, normalizeOnCat } = require('./src/typing-log');
const { cardPixels } = require('./src/color-card');
const { normalizeDisplaySettings, toDeviceCommands, toRoomCommand } = require('./src/display-settings');
const autostart = require('./src/windows-autostart');
// SkinManager removed in stock-only mode

const isDev = process.argv.includes('--dev');
const HIDDEN_ARG = '--hidden'; // Start in the tray, used by autostart
const QUIT_ARG = '--quit'; // Tells the copy that is running to quit; the installer uses it before replacing the files

// Keep a global reference of the window object
let mainWindow;
let tray;
let isQuitting = false;
let autostartEnabled = false;

// Initialize global instances
let eventEmitter;
let settingsManager;

// The app's language: the user's choice ('pl' or 'en'), or with 'auto' the system's: Polish there, English elsewhere.
// The texts in this file are Polish; say() gives them in the language (see renderer/lang.js).
const { translator } = require('./renderer/lang');
const LANGUAGES = ['auto', 'pl', 'en'];
function languageChoice() {
  const saved = settingsManager ? settingsManager.get('language', 'auto') : 'auto';
  return LANGUAGES.includes(saved) ? saved : 'auto';
}
function language() {
  const forced = process.env.BONGO_CAT_LANGUAGE; // For tests
  if (forced === 'pl' || forced === 'en') return forced;
  const choice = languageChoice();
  return choice !== 'auto' ? choice : (String(app.getLocale()).toLowerCase().startsWith('pl') ? 'pl' : 'en');
}
const say = (text) => translator(language())(text);
let esp32SerialManager;
let systemMonitor;
let keyboardMonitor;
let sensorReader = null;
let processorDriver = null;
let legacyCat;
let outfitStore;
let outfitSender;
let appearanceQueue = Promise.resolve(); // One change of outfit at a time
let autoConnector;
let catUpdater; // Writes the program that came with the app onto the cat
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
// Typing statistics: what the days of typing leave behind, and what of it the cat shows beside the clock
const TYPING_SINCE = 10; // The first program of the cat that shows more than the speed, and cheers for a record
const RESTS_SINCE = 14; // The first one that is not woken up for good when sparks and the smile are switched off
let restWhenConnected = () => {}; // Tells a cat that has just connected that nobody types, so that it may fall asleep
let typingLog;
let typingOnCat = 'wpm';
let lastTypingLine = '';
let lastWpm = 0;
let lastWpmSentTime = 0;
let lastConnectionStatus = { connected: false, port: null };
let lastEnhancedStats = null;
let boardSaveTimer = null;
let lastSentStatsConfig = null; // The board forgets its stats when it restarts, so this is cleared on connect

// Monitoring state
let monitoringActive = false;
// Global upload state to throttle other traffic during transfers
let uploadActive = false;

// Development mode indicator
if (isDev) {
  console.log('Running in development mode');
}

// Furs the board knows
const SKINS = ['stock', 'siamese', 'cyber', 'demon']; // The author's own furs
// The program of the cat that first knew each of the newer furs
const SKIN_SINCE = {};

function normalizeSkinName(skin) {
  const name = (skin || '').toString().trim().toLowerCase();
  return SKINS.includes(name) ? name : 'stock';
}

// A window that sits in the tray is closed for good after a moment: the page and its drawing cost about 80 MB,
// and everything the cat needs runs here, outside the window. It is built again when the user asks for it.
const PARK_DELAY_MS = 3000; // Long enough for the page to save a change made just before closing
let parkTimer = null;
let windowParkedInTray = false;
let settingsRequested = false; // "Ustawienia" was chosen in the tray while there was no window

function createWindow() {
  windowParkedInTray = false;
  // Create the browser window
  mainWindow = new BrowserWindow({
    width: 1120,
    height: Math.min(1030, screen.getPrimaryDisplay().workAreaSize.height),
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
    backgroundColor: '#2b1c40',
    // The page draws its own title bar; on Windows the system adds its buttons on top
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : isWindows ? 'hidden' : 'default',
    titleBarOverlay: isWindows ? { color: '#2b1c40', symbolColor: '#c3b0d9', height: 35 } : false
  });

  // Load the app
  mainWindow.loadFile('renderer/index.html');

  // Not 'ready-to-show': with a custom title bar it does not always come.
  // The window has the page's colour from the start, so nothing flashes.
  mainWindow.webContents.once('did-finish-load', () => {
    showWindow();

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
    const hidesToTray = process.platform === 'darwin' ||
      (isWindows && settingsManager?.shouldMinimizeToTray());
    if (!isQuitting && hidesToTray) {
      event.preventDefault();
      parkWindow();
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

/** Hides the window at once and closes it for good a moment later, unless it is shown again meanwhile */
function parkWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.hide();
  clearTimeout(parkTimer);
  parkTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isVisible()) return;
    windowParkedInTray = true; // So that the app does not take the missing window for a reason to quit
    mainWindow.destroy();
  }, PARK_DELAY_MS);
}

function showWindow() {
  clearTimeout(parkTimer);
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow(); // It shows itself once its page is loaded
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

/** A hidden window draws nothing, so live numbers and paw taps are not sent to it; it catches up within a second of being shown */
const isWindowWatched = () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

function sendToWindow(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

function createTray() {
  // Create tray icon
  const iconPath = path.join(__dirname, 'assets', 'icons', 'tray.png');
  const trayIcon = nativeImage.createFromPath(iconPath);
  tray = new Tray(trayIcon.resize({ width: 16, height: 16 }));

  updateTrayMenu();
  tray.setToolTip('Bongo Cat');

  // Handle tray click
  tray.on('click', () => {
    if (mainWindow?.isVisible() && !mainWindow.isMinimized()) {
      parkWindow();
    } else {
      showWindow();
    }
  });

  if (isWindows) {
    refreshAutostartState();
  }
}

function updateTrayMenu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: say('Pokaż Bongo Cat'),
      click: showWindow
    },
    {
      label: say('Ustawienia'),
      click: () => {
        const isLoaded = Boolean(mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading());
        showWindow();
        if (isLoaded) sendToWindow('show-settings');
        else settingsRequested = true; // The new window asks for it when it is ready
      }
    },
    ...(isWindows ? [{
      label: say('Uruchamiaj razem z Windowsem'),
      type: 'checkbox',
      checked: autostartEnabled,
      click: (item) => setAutostart(item.checked)
    }] : []),
    { type: 'separator' },
    {
      label: say('Zakończ Bongo Cat'),
      click: () => {
        if (staysForCatUpdate()) return;
        isQuitting = true;
        app.quit();
      }
    }
  ]));
}

async function refreshAutostartState() {
  try {
    autostartEnabled = await autostart.isEnabled(process.execPath);
  } catch (error) {
    console.error('Failed to check autostart:', error);
  }
  updateTrayMenu();
}

async function setAutostart(enabled) {
  try {
    if (enabled) {
      const appArgs = app.isPackaged ? [] : [app.getAppPath()];
      await autostart.enable({ exePath: process.execPath, args: [...appArgs, HIDDEN_ARG] });
    } else {
      await autostart.disable();
    }
  } catch (error) {
    console.error('Failed to change autostart:', error);
    dialog.showErrorBox('Bongo Cat', `${say('Nie udało się zmienić uruchamiania razem z Windowsem.')}\n\n${error.message}`);
  }
  await refreshAutostartState();
}

// Initialize application modules
function initializeModules() {
  try {
    // Create event emitter for inter-module communication
    eventEmitter = new EventEmitter();
    
    // Initialize managers
    settingsManager = new SettingsManager();
    esp32SerialManager = new ESP32SerialManager(eventEmitter);
    if (isWindows) {
      const resources = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build');
      sensorReader = new SensorReader({ libraryDir: path.join(resources, 'LibreHardwareMonitor') });
      sensorReader.start();
      processorDriver = new ProcessorDriver({ installer: path.join(resources, 'PawnIO', 'PawnIO_setup.exe') });
      catUpdater = new CatUpdater({ dir: path.join(resources, 'cat-update'), dataDir: app.getPath('userData') });
    }
    systemMonitor = new SystemMonitor(eventEmitter, sensorReader);
    legacyCat = new LegacyCat((command) => esp32SerialManager.sendQuietly(command));
    outfitStore = new OutfitStore(new Store({ name: 'bongo-cat-outfits' }));
    outfitSender = new OutfitSender(esp32SerialManager);
    keyboardMonitor = new KeyboardMonitor(eventEmitter);
    currentStatsConfig = settingsManager.getDisplaySettings().selectedStats || currentStatsConfig;
    typingOnCat = normalizeOnCat(settingsManager.getDisplaySettings().typingOnCat);
    const typingStore = new Store({ name: 'bongo-cat-typing' });
    typingLog = new TypingLog({ saved: typingStore.store, save: (data) => typingStore.set(data), onRecord: cheerForRecord });
    eventEmitter.on('key-counted', ({ time, isCorrection }) => typingLog.press(time, isCorrection));
    setInterval(showTypingLog, 1000);
    setInterval(() => typingLog.flush(), 15000);
    autoConnector = new AutoConnector({
      serial: esp32SerialManager,
      getOptions: () => settingsManager.getESP32Settings(),
      getRemembered: () => settingsManager.getRememberedDevice(),
      remember: (device) => settingsManager.saveRememberedDevice(device),
      onConnecting: (port) => setConnectionStatus({ connected: 'connecting', port })
    });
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

function setConnectionStatus(status) {
  lastConnectionStatus = status;
  sendToWindow('connection-change', status);
}

// Bring a freshly connected board in line with everything the user has saved
async function applySavedSettingsToDevice() {
  lastSentStatsConfig = null;
  lastWpmSent = -1;
  lastTypingLine = '';
  colorCardShown = false; // A cat that connects anew gets its saved look

  try {
    await sendDisplaySettingsToDevice(settingsManager.getDisplaySettings());
    sendEnhancedStatsToESP32(lastEnhancedStats);
    // Last, because an outfit may be a picture that takes a few seconds to send
    const appearance = settingsManager.getAppearance();
    if (appearance.rememberOnStartup) {
      await sendAppearanceToDevice(appearance);
    }
    restWhenConnected();
  } catch (error) {
    console.error('Failed to apply saved settings on connect:', error);
  }
}

// ---------- The colour card ----------

// The card is a tool for measuring a screen, not something people need: the window offers it only when the app
// was started with this argument
const COLOR_CARD_ARG = '--color-card';
let colorCardShown = false;

/**
 * Shows the card of colour patches on the cat in place of its outfit (the cat itself, not a pet, so that the
 * card is drawn), or puts the saved fur, outfit and pet back. For a photo that tells how the cat's screen renders colours.
 */
async function showColorCard(show) {
  if (!esp32SerialManager?.getConnectionStatus().isConnected) return { success: false, error: 'not connected' };
  if (!(lastConnectionStatus.firmware >= 3)) return { success: false, error: 'old program' };
  try {
    if (show) {
      await appearanceQueue;
      if (lastConnectionStatus.firmware >= PETS_SINCE) await esp32SerialManager.sendCommand('PET:OFF', 'high');
      await outfitSender.send({ pixels: cardPixels().toString('base64') });
      await esp32SerialManager.sendCommand('ELEMENT:custom', 'high');
    } else {
      await sendAppearanceToDevice(settingsManager.getAppearance());
    }
    colorCardShown = show === true;
    return { success: true, shown: colorCardShown };
  } catch (error) {
    console.error('The colour card:', error);
    return { success: false, error: error.message };
  }
}

// ---------- Typing statistics ----------

/** Once a second: the window gets the numbers, the cat the one it shows beside the clock and the best speed of the day */
function showTypingLog() {
  if (!typingLog) return;
  const now = Date.now();
  const onCat = typingLog.forCat(typingOnCat, lastWpm, now);
  if (isWindowWatched()) sendToWindow('typing-log', { ...typingLog.summary(now), choice: typingOnCat, onCat });
  if (lastConnectionStatus.connected !== true || !(lastConnectionStatus.firmware >= TYPING_SINCE)) return;
  // The speed itself goes out with every WPM: line; here the cat is only told that it is the speed it shows
  const line = `TYPING:${onCat.label}:${onCat.label === 'WPM' ? 0 : onCat.value}:${onCat.top}`;
  if (line === lastTypingLine) return;
  lastTypingLine = line;
  esp32SerialManager.sendQuietly(line);
}

/** The best speed of the day was beaten: the cat cheers, and so does its picture in the window */
function cheerForRecord() {
  if (lastConnectionStatus.connected === true && lastConnectionStatus.firmware >= TYPING_SINCE) esp32SerialManager.sendQuietly('CHEER', 'high');
  sendToWindow('cat-animation', { cheer: true });
}

// ---------- A new program for the cat ----------

/** While the cat's program is being written the app does not quit: the cat would be left without one. The window says why */
function staysForCatUpdate() {
  if (!catUpdater?.running) return false;
  showWindow();
  sendToWindow('cat-update-state', { stage: 'stay' });
  return true;
}

/** What the window needs to offer an update: the level of the program the app brought, or that there is none */
function getCatUpdate() {
  const bundled = catUpdater?.bundled() || null;
  return { available: bundled !== null, level: bundled?.level ?? null, name: bundled?.name ?? '', running: Boolean(catUpdater?.running) };
}

/**
 * Writes the program onto the cat on this port. The flasher needs the port for itself, so the cat is
 * disconnected first; afterwards the app connects again, whatever the outcome.
 */
let answerCatUpdate = null; // Set while the flasher waits for the user's answer about preparing a factory cat

/** The window is asked, and the dialog there answers through 'answer-cat-update'. No window, or no answer in time, is a no */
function askAboutPreparingCat() {
  return new Promise((resolve) => {
    const timer = setTimeout(() => answerCatUpdate?.(false), 9 * 60 * 1000);
    answerCatUpdate = (yes) => {
      clearTimeout(timer);
      answerCatUpdate = null;
      resolve(yes === true);
    };
    if (!mainWindow || mainWindow.isDestroyed()) answerCatUpdate(false);
    else sendToWindow('cat-update-state', { stage: 'ask-prepare' });
  });
}

async function updateCat(port) {
  if (!catUpdater || !autoConnector) return { success: false, reason: 'missing' };
  if (catUpdater.running) return { success: false, reason: 'running' };
  const path_ = typeof port === 'string' && port ? port : lastConnectionStatus.port;
  if (!path_) return { success: false, reason: 'busy' };
  await autoConnector.disconnect(); // Also keeps the app from reaching for the port while it is being written to
  outfitSender?.reset();
  let result;
  try {
    result = await catUpdater.run({ port: path_, onAskPrepare: askAboutPreparingCat, onState: (state) => sendToWindow('cat-update-state', state) });
  } catch (error) {
    console.error('Updating the cat failed:', error);
    result = { success: false, reason: 'unknown' };
  }
  answerCatUpdate?.(false);
  // The cat restarts with its new program; give it a moment, then connect as if the user had asked
  setTimeout(() => autoConnector.connect(path_).catch((error) => console.warn('Connecting after the update:', error.message)), result.success ? 3000 : 500);
  return result;
}

function sendAppearanceToDevice(appearance) {
  const change = appearanceQueue.then(() => changeAppearanceOnDevice(appearance));
  appearanceQueue = change.catch(() => {});
  return change;
}

async function changeAppearanceOnDevice({ skin, element, pet, petColor }) {
  // The colour comes before the pet, so that the pet appears in it at once. A pet without colour versions gets OFF
  if (lastConnectionStatus.firmware >= PET_COLORS_SINCE) {
    await esp32SerialManager.sendCommand(`PET_COLOR:${petColorFor(pet, petColor) || 'OFF'}`, 'high');
  }
  // A pet instead of the cat. The cat's fur and outfit are still sent: they are what shows once the cat is back,
  // and all that an older program of the cat can show
  if (lastConnectionStatus.firmware >= PETS_SINCE) {
    await esp32SerialManager.sendCommand(`PET:${normalizePet(pet) || 'OFF'}`, 'high');
  }
  const fur = normalizeSkinName(skin);
  // A cat that does not know a newer fur would keep the one it had before
  const isKnown = lastConnectionStatus.firmware >= (SKIN_SINCE[fur] || 0);
  await esp32SerialManager.sendCommand(`SKIN:${isKnown ? fur : 'stock'}`, 'high');
  let name = (element || '').trim().toLowerCase() || 'OFF';
  // The board has no picture of these outfits, or an older one, so the picture is sent first
  const outfit = lastConnectionStatus.firmware >= 3 ? outfitStore.find(name) || findExtraOutfit(name, fur) || findRedrawnOutfit(name) : null;
  if (outfit) {
    await outfitSender.send(outfit);
    name = 'custom';
  } else if (name.startsWith(OWN_OUTFIT) || name.startsWith(EXTRA_OUTFIT)) {
    name = 'OFF';
  }
  await esp32SerialManager.sendCommand(`ELEMENT:${name}`, 'high');
}

const ROOM_SINCE = 11; // The first program of the cat that knows own colours of the wall and the desk

async function sendDisplaySettingsToDevice(settings) {
  for (const command of toDeviceCommands(settings)) {
    await esp32SerialManager.sendCommand(command, 'high');
  }
  const room = toRoomCommand(settings);
  if (room && lastConnectionStatus.firmware >= ROOM_SINCE) await esp32SerialManager.sendCommand(room, 'high');
}

// Also store the settings in the board's own memory, for when it runs without the app.
// That memory wears out, so it is written only once the user stops changing things.
function saveSettingsOnBoardSoon() {
  clearTimeout(boardSaveTimer);
  boardSaveTimer = setTimeout(() => {
    if (esp32SerialManager.getConnectionStatus().isConnected) {
      esp32SerialManager.sendQuietly('SAVE_SETTINGS', 'high');
    }
  }, 3000);
}

// Keep the clock on the board right, whether or not the window is open
function startClockSync() {
  let lastMinute = null;
  setInterval(() => {
    const minute = new Date().getMinutes();
    if (minute === lastMinute || !esp32SerialManager.getConnectionStatus().isConnected) return;
    lastMinute = minute;
    esp32SerialManager.sendTimeUpdate();
  }, 1000);
}

// Send enhanced stats to ESP32 using dynamic protocol
function sendEnhancedStatsToESP32(stats) {
  if (lastConnectionStatus.firmware === 1) {
    if (stats) legacyCat.showStats(stats);
    return;
  }

  const shownStats = currentStatsConfig;

  // Send configuration ONLY when it actually changes
  const configString = shownStats.join(',');
  if (configString !== lastSentStatsConfig) {
    lastSentStatsConfig = configString;
    esp32SerialManager.sendQuietly(`STATS_CONFIG:${configString}`);
  }

  if (!stats || uploadActive || shownStats.length === 0) return;

  const values = {
    cpu: stats.cpu?.usage,
    cpu_temp: stats.cpu?.temperature,
    memory: stats.memory?.usage,
    gpu: stats.gpu?.usage,
    gpu_temp: stats.gpu?.temperature
  };
  const data = shownStats.map((stat) => Math.round(values[stat] || 0));
  esp32SerialManager.sendQuietly(`STATS_DATA:${data.join(',')}`);
}

// Setup event forwarding from modules to renderer
function setupEventForwarding() {
  eventEmitter.on('connection-change', (data) => {
    setConnectionStatus(data);
    if (data.connected === true) {
      legacyCat.reset();
      outfitSender.reset();
      applySavedSettingsToDevice();
    }
  });

  // Handle enhanced stats from the new system monitor
  eventEmitter.on(EVT_ENHANCED_STATS, (stats) => {
    
    if (isWindowWatched()) {
      mainWindow.webContents.send('enhanced-stats', stats);
    }
    
    // Cache enhanced stats for ESP32 sending
    lastEnhancedStats = stats;
    
      // STATS ONLY - No animation commands (animations now driven by keypress events only)
      if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
        sendEnhancedStatsToESP32(stats);
      }
  });
  
  eventEmitter.on('typing-stats', (stats) => {
    lastWpm = Math.max(0, Math.round(stats?.wpm || 0));
    if (isWindowWatched()) {
      mainWindow.webContents.send('typing-stats', stats);
    }
    
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      const now = Date.now();
      const wpmRounded = Math.max(0, Math.round(stats?.wpm || 0));
      const shouldSend =
        !Number.isNaN(wpmRounded) &&
        (wpmRounded !== lastWpmSent || (now - lastWpmSentTime) > 1000);

      if (shouldSend) {
        esp32SerialManager.sendQuietly(`WPM:${wpmRounded}`);
        if (lastConnectionStatus.firmware === 1) legacyCat.showTyping(wpmRounded);
        lastWpmSent = wpmRounded;
        lastWpmSentTime = now;
      }
    }
  });

  let restAfterTyping = () => {};
  let sparksAreOn = false; // The app has sparks switched on: typing has gone on for 5 s, breaks of up to 3 s included
  let catRests = true;     // The cat was last told that nobody types
  // CONTINUOUS TYPING EFFECTS: Handle 5-second threshold for click effects
  eventEmitter.on('typing-effects', (effectData) => {
    sparksAreOn = effectData.action === 'enable';
    if (isWindowWatched()) sendToWindow('cat-animation', { sparks: effectData.action === 'enable' });
    if (uploadActive) return;
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      if (effectData.action === 'enable') {
        // Use new keypress-compatible command for effects
        esp32SerialManager.sendQuietly('KEYPRESS_EFFECTS_ON', 'high');
        console.log('✨ Enabled typing effects after 5 seconds of continuous typing');
      } else if (effectData.action === 'disable') {
        // Return to normal typing state
        esp32SerialManager.sendQuietly('KEYPRESS_EFFECTS_OFF', 'high');
        restAfterTyping();
        console.log('✨ Disabled typing effects - returned to normal');
      }
    } else {
      console.log('✨ Effects command not sent - ESP32 not connected');
    }
  });

  // CONTINUOUS TYPING HAPPY FACE: Handle 10-second threshold for happy face
  eventEmitter.on('typing-happy-face', (happyData) => {
    if (isWindowWatched()) sendToWindow('cat-animation', { happy: happyData.action === 'enable' });
    if (uploadActive) return;
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      if (happyData.action === 'enable') {
        // Use new keypress-compatible command for happy face + effects
        esp32SerialManager.sendQuietly('KEYPRESS_HAPPY_ON', 'high');
        console.log('😊 Enabled happy face after 10 seconds of continuous typing');
      } else if (happyData.action === 'disable') {
        // Disable happy face + effects
        esp32SerialManager.sendQuietly('KEYPRESS_HAPPY_OFF', 'high');
        restAfterTyping();
        console.log('😊 Disabled happy face - returned to normal');
      }
    } else {
      console.log('😊 Happy face command not sent - ESP32 not connected');
    }
  });

  // KEYPRESS-DRIVEN ANIMATION: Listen for animation frame events
  const pawTapper = new PawTapper((command) => esp32SerialManager.sendQuietly(command, 'high'));
  let lastTapAt = 0;
  // Sparks and the smile are switched off a few seconds after the typing ended. A cat's program older than level 14
  // takes that as "typing again": it puts a paw on the keys, keeps it there and never falls asleep. Telling such a
  // cat once more that nobody types puts it right.
  restAfterTyping = () => {
    if (lastConnectionStatus.firmware >= RESTS_SINCE || Date.now() - lastTapAt <= 600) return;
    if (!uploadActive && esp32SerialManager.getConnectionStatus().isConnected) pawTapper.idle();
  };
  restWhenConnected = () => { if (Date.now() - lastTapAt > 600) { catRests = true; pawTapper.idle(); } };
  eventEmitter.on('animation-frame', (frameData) => {
    const idle = frameData.isIdle || frameData.frame === 'IDLE';
    if (frameData.action === 'single_tap') {
      lastTapAt = Date.now();
      if (isWindowWatched()) sendToWindow('cat-animation', { tap: frameData.frame === 'LEFT_PAW' ? 'left' : 'right' });
    } else if (idle && isWindowWatched()) {
      sendToWindow('cat-animation', { typing: false }); // The cat stops smiling as soon as it rests
    }
    if (uploadActive || !esp32SerialManager.getConnectionStatus().isConnected) return;
    if (idle) {
      catRests = true;
      pawTapper.idle();
    } else if (frameData.action === 'single_tap') {
      // A break of one to three seconds makes the cat rest while the sparks stay switched on here. The cat's
      // program forgets them when it rests, so it is told again with the first key after the break
      if (catRests && sparksAreOn) esp32SerialManager.sendQuietly('KEYPRESS_EFFECTS_ON', 'high');
      catRests = false;
      pawTapper.tap(frameData.frame);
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

// App event handlers
app.whenReady().then(async () => {
  // Elevate entire app on Windows for reliable sensors. A copy that only carries the wish to quit needs no rights
  if (process.platform === 'win32' && !process.argv.includes(QUIT_ARG)) {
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

  // Two copies would fight over the cat's port. Checked only now because the copy
  // without administrator rights starts a second one above before it quits.
  if (!app.requestSingleInstanceLock()) {
    return app.quit();
  }
  // Nothing was running: there is nobody to tell, and this copy must not start the app
  if (process.argv.includes(QUIT_ARG)) {
    return app.quit();
  }
  app.on('second-instance', (_event, argv) => {
    if (argv.includes(QUIT_ARG)) {
      if (staysForCatUpdate()) return;
      isQuitting = true; // Or closing the window would only send it to the tray
      app.quit();
      return;
    }
    if (!argv.includes(HIDDEN_ARG)) showWindow();
  });

  // Initialize modules first
  initializeModules();
  
  // Create UI. Started with Windows, the app stays in the tray and builds its window only when asked
  if (process.argv.includes(HIDDEN_ARG)) windowParkedInTray = true;
  else createWindow();
  createTray();

  autoConnector.start();
  startClockSync();

  // Handle app activation (macOS)
  app.on('activate', showWindow);
});

// Quit when all windows are closed
app.on('window-all-closed', () => {
  // On macOS, keep app running even when all windows are closed.
  // Elsewhere too, when the window was only closed to save memory while the app sits in the tray
  if (process.platform !== 'darwin' && !windowParkedInTray) {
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

// A window that was just built asks what it was opened for
ipcMain.handle('window-ready', () => {
  const openSettings = settingsRequested;
  settingsRequested = false;
  return { openSettings };
});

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

ipcMain.handle('get-connection-status', () => lastConnectionStatus);
ipcMain.handle('get-cat-update', () => getCatUpdate());
ipcMain.on('get-language', (event) => { event.returnValue = { language: language(), choice: languageChoice() }; });
ipcMain.handle('set-language', (_event, choice) => {
  if (!settingsManager || !LANGUAGES.includes(choice)) return { language: language(), choice: languageChoice() };
  settingsManager.set('language', choice);
  if (tray) updateTrayMenu(); // The menu by the clock speaks the language too
  return { language: language(), choice };
});
ipcMain.handle('start-cat-update', (_event, port) => updateCat(port));
ipcMain.handle('answer-cat-update', (_event, yes) => { answerCatUpdate?.(yes === true); });

ipcMain.handle('connect-to-device', async (event, port) => {
  try {
    if (!autoConnector) {
      throw new Error('Serial manager not initialized');
    }
    return await autoConnector.connect(port);
  } catch (error) {
    console.error('Connect to device error:', error);
    throw error;
  }
});

ipcMain.handle('disconnect-device', async () => {
  try {
    if (!autoConnector) {
      throw new Error('Serial manager not initialized');
    }
    return await autoConnector.disconnect();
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

ipcMain.handle('get-color-card', () => ({ pixels: cardPixels().toString('base64'), shown: colorCardShown, offered: process.argv.includes(COLOR_CARD_ARG) }));
ipcMain.handle('show-color-card', (_event, show) => showColorCard(show === true));

ipcMain.handle('get-typing-log', () => {
  const now = Date.now();
  return { ...typingLog.summary(now), choice: typingOnCat, onCat: typingLog.forCat(typingOnCat, lastWpm, now) };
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
    return {
      ...settingsManager.getAllSettings(),
      display: settingsManager.getDisplaySettings(),
      activeStats: currentStatsConfig
    };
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

    await sendAppearanceToDevice(appearance);
    colorCardShown = false; // A fur, outfit or pet was chosen: that is what the cat shows now
    return { success: true };
  } catch (error) {
    console.error('apply-appearance error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('save-appearance', async (event, appearance) => {
  try {
    if (!settingsManager) throw new Error('Settings manager not initialized');
    settingsManager.set('appearance', {
      skin: normalizeSkinName(appearance?.skin),
      element: (appearance?.element || '').trim().toLowerCase(),
      pet: normalizePet(appearance?.pet),
      petColor: normalizePetColor(appearance?.petColor),
      rememberOnStartup: appearance?.rememberOnStartup !== false
    });
    return { success: true };
  } catch (error) {
    console.error('save-appearance error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-appearance', async () => {
  try {
    if (!settingsManager) throw new Error('Settings manager not initialized');
    return settingsManager.getAppearance(); // Not the raw value: a fur or outfit that is gone falls back there
  } catch (error) {
    console.error('get-appearance error:', error);
    return { skin: 'stock', element: '', rememberOnStartup: true };
  }
});

// The user's own outfits
ipcMain.handle('get-outfits', () => outfitStore.list());

ipcMain.handle('save-outfit', async (event, outfit) => {
  try {
    const saved = outfitStore.save(outfit);
    // Show the change right away when the cat is wearing it
    const appearance = settingsManager.getAppearance();
    if (appearance.element === OWN_OUTFIT + saved.id && esp32SerialManager.getConnectionStatus().isConnected) {
      await sendAppearanceToDevice(appearance);
    }
    return { success: true, outfit: saved };
  } catch (error) {
    console.error('Failed to save the outfit:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('remove-outfit', (event, id) => outfitStore.remove(id));

// Enhanced Settings Handler for Dynamic Stats
ipcMain.handle('apply-enhanced-settings', async (event, rawSettings) => {
  try {
    if (!settingsManager) throw new Error('Settings manager not initialized');
    const settings = normalizeDisplaySettings(rawSettings);

    if (!settingsManager.saveDisplaySettings(settings)) {
      throw new Error('Could not write the settings file');
    }
    if (settings.selectedStats) {
      currentStatsConfig = settings.selectedStats;
    }
    if (settings.typingOnCat) {
      typingOnCat = settings.typingOnCat;
      showTypingLog();
    }

    if (esp32SerialManager?.getConnectionStatus().isConnected) {
      try {
        await sendDisplaySettingsToDevice(settings);
        sendEnhancedStatsToESP32(lastEnhancedStats);
        saveSettingsOnBoardSoon();
      } catch (error) {
        console.error('Settings are saved and will be sent after reconnecting:', error);
      }
    }

    return { success: true };
  } catch (error) {
    console.error('❌ Failed to apply enhanced settings:', error);
    return { success: false, error: error.message };
  }
});

// Start with Windows
ipcMain.handle('get-autostart', () => autostartEnabled);

ipcMain.handle('set-autostart', async (event, enabled) => {
  await setAutostart(enabled === true);
  return autostartEnabled;
});

// Whether the temperature sensors can be read
ipcMain.handle('get-sensor-status', () => {
  const { cpuTemperature, gpuTemperature, processorDriverMissing } = sensorReader?.latest() || {};
  const cpu = typeof cpuTemperature === 'number';
  // The processor is read through the PawnIO driver (or through a running HWiNFO). The app brings the driver's
  // official installer and offers it in the settings when the driver is what is missing
  const needsDriver = !cpu && processorDriverMissing === true;
  return { cpu, gpu: typeof gpuTemperature === 'number', needsDriver, canInstallDriver: needsDriver && processorDriver?.available() === true };
});

// The user clicked "Zainstaluj sterownik": the driver's own installer runs, then the sensors are read anew
ipcMain.handle('install-processor-driver', async () => {
  if (!processorDriver) return { ok: false, reason: 'missing' };
  const result = await processorDriver.install();
  if (result.ok) sensorReader?.restart();
  return result;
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
    
    typingLog?.flush();

    // Disconnect ESP32
    autoConnector?.stop();
    if (esp32SerialManager && esp32SerialManager.getConnectionStatus().isConnected) {
      await esp32SerialManager.disconnect();
    }
    
    console.log('App cleanup completed');
  } catch (error) {
    console.error('Error during app cleanup:', error);
  }
});