const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // The app's language: { language: 'pl' | 'en' (what is shown), choice: 'auto' | 'pl' | 'en' (what the user chose) }.
  // Asked for at once, before the page shows its first text
  language: ipcRenderer.sendSync('get-language'),
  setLanguage: (choice) => ipcRenderer.invoke('set-language', choice),
  // App info
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getPlatform: () => ipcRenderer.invoke('get-platform'),

  // Serial communication (to be implemented)
  getSerialPorts: () => ipcRenderer.invoke('get-serial-ports'),
  getAvailablePorts: () => ipcRenderer.invoke('get-serial-ports'),
  connect: (port) => ipcRenderer.invoke('connect-to-device', port),
  disconnect: () => ipcRenderer.invoke('disconnect-device'),
  connectToDevice: (port) => ipcRenderer.invoke('connect-to-device', port),
  disconnectDevice: () => ipcRenderer.invoke('disconnect-device'),
  getConnectionStatus: () => ipcRenderer.invoke('get-connection-status'),
  sendSerialData: (data) => ipcRenderer.invoke('send-serial-data', data),
  sendSerialCommand: (command) => ipcRenderer.invoke('send-serial-command', command),

  // System monitoring (to be implemented)
  getSystemStats: () => ipcRenderer.invoke('get-system-stats'),
  startMonitoring: () => ipcRenderer.invoke('start-monitoring'),
  stopMonitoring: () => ipcRenderer.invoke('stop-monitoring'),

  // Keyboard monitoring (to be implemented)
  startKeyboardMonitoring: () => ipcRenderer.invoke('start-keyboard-monitoring'),
  stopKeyboardMonitoring: () => ipcRenderer.invoke('stop-keyboard-monitoring'),
  getTypingStats: () => ipcRenderer.invoke('get-typing-stats'),
  windowReady: () => ipcRenderer.invoke('window-ready'),
  getKeyboardPermissionStatus: () => ipcRenderer.invoke('get-keyboard-permission-status'),
  retryKeyboardMonitoring: () => ipcRenderer.invoke('retry-keyboard-monitoring'),

  // Settings management (to be implemented)
  getSettings: () => ipcRenderer.invoke('get-settings'),
  applySettings: (settings) => ipcRenderer.invoke('apply-settings', settings),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  resetSettings: () => ipcRenderer.invoke('reset-settings'),
  
  // Appearance (attire)
  applyAppearance: (appearance) => ipcRenderer.invoke('apply-appearance', appearance),
  saveAppearance: (appearance) => ipcRenderer.invoke('save-appearance', appearance),
  getAppearance: () => ipcRenderer.invoke('get-appearance'),
  getOutfits: () => ipcRenderer.invoke('get-outfits'),
  saveOutfit: (outfit) => ipcRenderer.invoke('save-outfit', outfit),
  removeOutfit: (id) => ipcRenderer.invoke('remove-outfit', id),
  
  // Enhanced settings for dynamic stats
  applyEnhancedSettings: (settings) => ipcRenderer.invoke('apply-enhanced-settings', settings),
  
  getSensorStatus: () => ipcRenderer.invoke('get-sensor-status'),
  installProcessorDriver: () => ipcRenderer.invoke('install-processor-driver'),
  
  
  
  // Manual WPM testing for fallback mode



  // Start with Windows
  // The colour card, for seeing how the cat's screen renders colours
  getColorCard: () => ipcRenderer.invoke('get-color-card'),
  showColorCard: (show) => ipcRenderer.invoke('show-color-card', show),

  // Typing statistics
  getTypingLog: () => ipcRenderer.invoke('get-typing-log'),
  onTypingLog: (callback) => ipcRenderer.on('typing-log', callback),

  // A new program for the cat
  getCatUpdate: () => ipcRenderer.invoke('get-cat-update'),
  startCatUpdate: (port) => ipcRenderer.invoke('start-cat-update', port),
  answerCatUpdate: (yes) => ipcRenderer.invoke('answer-cat-update', yes),
  onCatUpdateState: (callback) => ipcRenderer.on('cat-update-state', callback),

  getAutostart: () => ipcRenderer.invoke('get-autostart'),
  setAutostart: (enabled) => ipcRenderer.invoke('set-autostart', enabled),

  // Event listeners
  onCatAnimation: (callback) => ipcRenderer.on('cat-animation', callback),
  onSerialData: (callback) => ipcRenderer.on('serial-data', callback),
  onConnectionChange: (callback) => ipcRenderer.on('connection-change', callback),
  onTypingStats: (callback) => ipcRenderer.on('typing-stats', callback),
  onEnhancedStats: (callback) => ipcRenderer.on('enhanced-stats', callback),
  onKeyboardFallback: (callback) => ipcRenderer.on('keyboard-fallback', callback),
  onKeyboardPermissionRequired: (callback) => ipcRenderer.on('keyboard-permission-required', callback),
  onShowSettings: (callback) => ipcRenderer.on('show-settings', callback),
  onUploadProgress: (callback) => ipcRenderer.on('upload-progress', callback),

  // Remove listeners
  removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel)
});

// Log that preload script has loaded
console.log('Bongo Cat Electron - Preload script loaded');