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

  // Settings management (to be implemented)
  getSettings: () => ipcRenderer.invoke('get-settings'),
  applySettings: (settings) => ipcRenderer.invoke('apply-settings', settings),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  resetSettings: () => ipcRenderer.invoke('reset-settings'),
  
  // Enhanced settings for dynamic stats
  applyEnhancedSettings: (settings) => ipcRenderer.invoke('apply-enhanced-settings', settings),
  
  // LHM (LibreHardwareMonitor) status
  getLhmStatus: () => ipcRenderer.invoke('get-lhm-status'),
  
  // Skin upload and management
  uploadSkin: (options) => ipcRenderer.invoke('upload-skin', options),           // Legacy ZIP upload
  uploadTransferFile: (options) => ipcRenderer.invoke('upload-transfer-file', options), // New JSON upload
  getUploadedSkins: () => ipcRenderer.invoke('get-uploaded-skins'),
  getAvailableSkins: () => ipcRenderer.invoke('get-available-skins'),
  applySkin: (skinName) => ipcRenderer.invoke('apply-skin', skinName),
  resetToStock: () => ipcRenderer.invoke('reset-to-stock'),
  clearAllSkins: () => ipcRenderer.invoke('clear-all-skins'),
  loadSkin: (skinName) => ipcRenderer.invoke('load-skin', skinName),
  getSkinPreview: (skinName) => ipcRenderer.invoke('get-skin-preview', skinName),
  deleteSkin: (skinName) => ipcRenderer.invoke('delete-skin', skinName),
  
  // Manual WPM testing for fallback mode



  // Event listeners
  onSerialData: (callback) => ipcRenderer.on('serial-data', callback),
  onConnectionChange: (callback) => ipcRenderer.on('connection-change', callback),
  onSystemStats: (callback) => ipcRenderer.on('system-stats', callback),
  onTypingStats: (callback) => ipcRenderer.on('typing-stats', callback),
  onKeyboardFallback: (callback) => ipcRenderer.on('keyboard-fallback', callback),
  onShowSettings: (callback) => ipcRenderer.on('show-settings', callback),
  onUploadProgress: (callback) => ipcRenderer.on('upload-progress', callback),

  // Remove listeners
  removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel)
});

// Log that preload script has loaded
console.log('Bongo Cat Electron - Preload script loaded');