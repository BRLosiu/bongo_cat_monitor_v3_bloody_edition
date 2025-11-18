const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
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
  getKeyboardPermissionStatus: () => ipcRenderer.invoke('get-keyboard-permission-status'),
  retryKeyboardMonitoring: () => ipcRenderer.invoke('retry-keyboard-monitoring'),
  syncTimeNow: (timeString) => ipcRenderer.invoke('sync-time-now', timeString),

  // Settings management (to be implemented)
  getSettings: () => ipcRenderer.invoke('get-settings'),
  applySettings: (settings) => ipcRenderer.invoke('apply-settings', settings),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  resetSettings: () => ipcRenderer.invoke('reset-settings'),
  
  // Appearance (attire)
  applyAppearance: (appearance) => ipcRenderer.invoke('apply-appearance', appearance),
  saveAppearance: (appearance) => ipcRenderer.invoke('save-appearance', appearance),
  getAppearance: () => ipcRenderer.invoke('get-appearance'),
  getSkinAccess: () => ipcRenderer.invoke('get-skin-access'),
  unlockSkinTier: (password) => ipcRenderer.invoke('unlock-skin-tier', password),
  
  // Enhanced settings for dynamic stats
  applyEnhancedSettings: (settings) => ipcRenderer.invoke('apply-enhanced-settings', settings),
  
  // LHM (LibreHardwareMonitor) status
  getLhmStatus: () => ipcRenderer.invoke('get-lhm-status'),
  
  
  
  // Manual WPM testing for fallback mode



  // Event listeners
  onSerialData: (callback) => ipcRenderer.on('serial-data', callback),
  onConnectionChange: (callback) => ipcRenderer.on('connection-change', callback),
  onSystemStats: (callback) => ipcRenderer.on('system-stats', callback),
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