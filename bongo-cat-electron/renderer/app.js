/**
 * Bongo Cat Electron App - Upload Interface
 * Handles skin upload functionality with PNG conversion and ESP32 communication
 */

// Global state
let selectedTransferFile = null;
let uploadInProgress = false;
let uploadCancelled = false;

// DOM Elements
const elements = {
    // Transfer file selection (main upload method)
    selectTransferFileBtn: null,
    transferFileInput: null,
    selectedTransferFileName: null,
    
    // Upload controls
    uploadTransferBtn: null,
    cancelUploadBtn: null,
    
    // Progress
    uploadProgress: null,
    progressFill: null,
    progressMessage: null,
    progressPercentage: null,
    
    // Status
    uploadStatus: null,
    
    // Uploaded skins management
    uploadedSkinsList: null,
    refreshUploadedBtn: null,
    clearSkinsBtn: null,
    
    // Connection
    connectionStatus: null,
    portSelect: null,
    connectBtn: null,
    refreshBtn: null,
    
    // Current skin display
    currentSkinName: null,
    resetToStockBtn: null,
    
    // Settings modal
    settingsBtn: null,
    settingsModal: null,
    closeSettings: null,
    applySettings: null,
    saveSettings: null,
    resetSettings: null,
    
    // Stats elements
    wpmValue: null,
    cpuValue: null,
    ramValue: null,
    timeValue: null
};

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    initializeElements();
    setupEventListeners();
    initializeConnection();
    refreshAvailablePorts();
    refreshUploadedSkins();
    updateCurrentSkinDisplay();
    startStatsUpdates();
    setupStatsEventListeners();
});

/**
 * Initialize DOM element references
 */
function initializeElements() {
    // Transfer file selection (main upload method)
    elements.selectTransferFileBtn = document.getElementById('selectTransferFileBtn');
    elements.transferFileInput = document.getElementById('transferFileInput');
    elements.selectedTransferFileName = document.getElementById('selectedTransferFileName');
    
    // Upload controls
    elements.uploadTransferBtn = document.getElementById('uploadTransferBtn');
    elements.cancelUploadBtn = document.getElementById('cancelUploadBtn');
    
    // Progress
    elements.uploadProgress = document.getElementById('uploadProgress');
    elements.progressFill = document.getElementById('progressFill');
    elements.progressMessage = document.getElementById('progressMessage');
    elements.progressPercentage = document.querySelector('.progress-percentage');
    
    // Status
    elements.uploadStatus = document.getElementById('uploadStatus');
    
    // Uploaded skins management
    elements.uploadedSkinsList = document.getElementById('uploadedSkinsList');
    elements.refreshUploadedBtn = document.getElementById('refreshUploadedBtn');
    elements.clearSkinsBtn = document.getElementById('clearSkinsBtn');
    
    // Connection
    elements.connectionStatus = document.getElementById('connectionStatus');
    elements.portSelect = document.getElementById('portSelect');
    elements.connectBtn = document.getElementById('connectBtn');
    elements.refreshBtn = document.getElementById('refreshBtn');
    
    // Current skin display
    elements.currentSkinName = document.getElementById('currentSkinName');
    elements.resetToStockBtn = document.getElementById('resetToStockBtn');
    
    // Settings modal
    elements.settingsBtn = document.getElementById('settingsBtn');
    elements.settingsModal = document.getElementById('settingsModal');
    elements.closeSettings = document.getElementById('closeSettings');
    elements.applySettings = document.getElementById('applySettings');
    elements.saveSettings = document.getElementById('saveSettings');
    elements.resetSettings = document.getElementById('resetSettings');
    
    // Stats elements
    elements.wpmValue = document.getElementById('wpmValue');
    elements.cpuValue = document.getElementById('cpuValue');
    elements.ramValue = document.getElementById('ramValue');
    elements.timeValue = document.getElementById('timeValue');
    
    // New skin manager elements
    elements.activeSkinPreview = document.getElementById('activeSkinPreview');
    elements.fileSelectionStatus = document.getElementById('fileSelectionStatus');
}

/**
 * Setup all event listeners
 */
function setupEventListeners() {
    // Transfer file selection (main upload method)
    elements.selectTransferFileBtn?.addEventListener('click', () => {
        elements.transferFileInput?.click();
    });
    
    elements.transferFileInput?.addEventListener('change', handleTransferFileSelect);
    
    // Show file selection status when file is selected
    elements.transferFileInput?.addEventListener('change', updateFileSelectionUI);
    
    // Upload controls
    elements.uploadTransferBtn?.addEventListener('click', () => uploadTransferFile());
    elements.cancelUploadBtn?.addEventListener('click', cancelUpload);
    
    // Uploaded skins management
    elements.refreshUploadedBtn?.addEventListener('click', refreshUploadedSkins);
    elements.clearSkinsBtn?.addEventListener('click', clearAllSkins);
    
    // Connection
    elements.connectBtn?.addEventListener('click', handleConnection);
    elements.refreshBtn?.addEventListener('click', refreshAvailablePorts);
    
    // Current skin management
    elements.resetToStockBtn?.addEventListener('click', resetToStock);
    
    // Settings modal
    elements.settingsBtn?.addEventListener('click', openSettings);
    elements.closeSettings?.addEventListener('click', closeSettings);
    elements.applySettings?.addEventListener('click', applySettings);
    elements.saveSettings?.addEventListener('click', saveSettings);
    elements.resetSettings?.addEventListener('click', resetSettings);
    
    // Close modal when clicking outside
    elements.settingsModal?.addEventListener('click', (e) => {
        if (e.target === elements.settingsModal) {
            closeSettings();
        }
    });
}

/**
 * Initialize connection state
 */
function initializeConnection() {
    updateConnectionStatus(false, null);
}



/**
 * Handle transfer file (JSON) selection
 */
async function handleTransferFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        try {
            // Validate file type
            if (!file.name.toLowerCase().endsWith('.json')) {
                throw new Error('Please select a JSON transfer file');
            }
            
            // Read and parse JSON
            const text = await file.text();
            const transferData = JSON.parse(text);
            
            // Validate JSON structure
            if (!transferData.skin_name || !transferData.files || !transferData.chunk_size) {
                throw new Error('Invalid transfer file format. Please use a file generated by the Python Skin Converter.');
            }
            
            if (transferData.files.length !== 15) {
                throw new Error(`Invalid skin: expected 15 sprites, found ${transferData.files.length}`);
            }
            
            if (transferData.chunk_size !== 75) {
                throw new Error(`Invalid chunk size: expected 75 bytes, found ${transferData.chunk_size}`);
            }
            
            // Store transfer data
            selectedTransferFile = {
                name: file.name,
                size: file.size,
                transferData: transferData,
                originalFile: file
            };
            
                    elements.selectedTransferFileName.textContent = file.name;
        elements.selectedTransferFileName.classList.add('has-file');
        
        // Show file selection status
        updateFileSelectionUI();
        
        validateTransferForm();
        showStatus(`Transfer file loaded: ${transferData.skin_name} (${transferData.total_chunks} chunks)`, 'success');
            
        } catch (error) {
            console.error('Failed to read transfer file:', error);
            showStatus('Failed to read transfer file: ' + error.message, 'error');
            selectedTransferFile = null;
            elements.selectedTransferFileName.textContent = 'No file selected';
            elements.selectedTransferFileName.classList.remove('has-file');
            validateTransferForm();
        }
    } else {
        selectedTransferFile = null;
        elements.selectedTransferFileName.textContent = 'No file selected';
        elements.selectedTransferFileName.classList.remove('has-file');
        updateFileSelectionUI();
        validateTransferForm();
    }
}



/**
 * Validate transfer file form
 */
function validateTransferForm() {
    const hasTransferFile = selectedTransferFile !== null;
    const isConnected = elements.connectionStatus?.querySelector('.status-dot')?.classList.contains('connected');
    
    const canUploadTransfer = hasTransferFile && isConnected && !uploadInProgress;
    
    if (elements.uploadTransferBtn) elements.uploadTransferBtn.disabled = !canUploadTransfer;
}



/**
 * Upload transfer file (JSON) to ESP32
 */
async function uploadTransferFile() {
    if (!selectedTransferFile) {
        showStatus('Please select a transfer JSON file first', 'error');
        return;
    }
    
    uploadInProgress = true;
    uploadCancelled = false;
    validateTransferForm();
    
    try {
        const transferData = selectedTransferFile.transferData;
        
        // Show progress
        showProgress(true);
        updateProgress(0, 'Starting upload...');
        
        // Use the new transfer upload method
        const result = await window.electronAPI.uploadTransferFile({
            transferData: transferData,
            fileName: selectedTransferFile.name
        });
        
        if (uploadCancelled) {
            showStatus('Upload cancelled by user', 'warning');
            return;
        }
        
        if (result.success) {
            showStatus(`✅ Skin "${transferData.skin_name}" uploaded successfully!`, 'success');
            updateProgress(100, 'Upload completed!');
            
            // Clear selection
            selectedTransferFile = null;
            elements.transferFileInput.value = '';
            elements.selectedTransferFileName.textContent = 'No file selected';
            elements.selectedTransferFileName.classList.remove('has-file');
            
            // Refresh skin lists
            updateCurrentSkinDisplay();
            refreshUploadedSkins();
            // Save the newly uploaded skin as active
            await saveLastUsedSkin(transferData.skin_name);
        } else {
            throw new Error(result.error || 'Upload failed');
        }
        
    } catch (error) {
        console.error('Upload transfer error:', error);
        showStatus('❌ Upload failed: ' + error.message, 'error');
        updateProgress(0, 'Upload failed');
    } finally {
        uploadInProgress = false;
        setTimeout(() => showProgress(false), 2000); // Hide progress after 2 seconds
        validateTransferForm();
    }
}

/**
 * Cancel upload
 */
function cancelUpload() {
    uploadCancelled = true;
    showStatus('Cancelling upload...', 'warning');
    // The upload function will check uploadCancelled flag
}

/**
 * Show/hide upload progress
 */
function showProgress(visible) {
    if (elements.uploadProgress) {
        elements.uploadProgress.style.display = visible ? 'block' : 'none';
    }
}

/**
 * Update progress bar and message
 */
function updateProgress(percentage, message) {
    if (elements.progressFill) {
        elements.progressFill.style.width = percentage + '%';
    }
    if (elements.progressPercentage) {
        elements.progressPercentage.textContent = Math.round(percentage) + '%';
    }
    if (elements.progressMessage) {
        elements.progressMessage.textContent = message;
    }
}

/**
 * Show status message
 */
function showStatus(message, type = 'info') {
    if (!elements.uploadStatus) return;
    
    elements.uploadStatus.textContent = message;
    elements.uploadStatus.className = `upload-status ${type}`;
    
    // Auto-hide success messages after 5 seconds
    if (type === 'success') {
        setTimeout(() => {
            if (elements.uploadStatus.textContent === message) {
                elements.uploadStatus.textContent = '';
                elements.uploadStatus.className = 'upload-status';
            }
        }, 5000);
    }
}

/**
 * Refresh list of uploaded skins
 */
async function refreshUploadedSkins() {
    if (!elements.uploadedSkinsList) return;
    
    try {
        const skins = await window.electronAPI.getUploadedSkins();
        
        if (skins.length === 0) {
            elements.uploadedSkinsList.innerHTML = '<div class="no-skins">No custom skins uploaded yet</div>';
        } else {
            elements.uploadedSkinsList.innerHTML = skins.map(skin => `
                <div class="skin-card">
                    <div class="skin-preview" id="preview-${skin.name}">
                        <div class="preview-placeholder">Loading...</div>
                    </div>
                    <div class="skin-card-content">
                        <div class="skin-card-header">
                            <div class="skin-card-name">${skin.name}</div>
                            <div class="skin-card-status">${skin.sprites} sprites</div>
                        </div>
                        <div class="skin-card-actions">
                            <button class="btn btn-primary btn-small" onclick="loadSkin('${skin.name}')">Load</button>
                            <button class="btn btn-outline btn-small" onclick="deleteSkin('${skin.name}')">Delete</button>
                        </div>
                    </div>
                </div>
            `).join('');
            
            // Load previews for each skin
            skins.forEach(skin => loadSkinCardPreview(skin.name));
        }
    } catch (error) {
        console.error('Failed to refresh uploaded skins:', error);
        elements.uploadedSkinsList.innerHTML = '<div class="no-skins">Error loading skins</div>';
    }
}

/**
 * Load preview for skin card
 */
async function loadSkinCardPreview(skinName) {
    const previewElement = document.getElementById(`preview-${skinName}`);
    if (!previewElement) return;
    
    try {
        const result = await window.electronAPI.getSkinPreview(skinName);
        if (result.success && result.previewPath) {
            previewElement.innerHTML = `
                <img src="file://${result.previewPath}" alt="${skinName} preview" class="preview-image"
                     onerror="this.parentElement.innerHTML='<div class=\\"preview-placeholder\\">🎨 ${skinName}</div>'">
            `;
        } else {
            previewElement.innerHTML = `<div class="preview-placeholder">🎨 ${skinName}</div>`;
        }
    } catch (error) {
        console.error(`Failed to load preview for ${skinName}:`, error);
        previewElement.innerHTML = `<div class="preview-placeholder">❓ ${skinName}</div>`;
    }
}

/**
 * Clear all uploaded skins
 */
async function clearAllSkins() {
    if (!confirm('Are you sure you want to delete all uploaded skins? This cannot be undone.')) {
        return;
    }
    
    try {
        const result = await window.electronAPI.clearAllSkins();
        if (result.success) {
            showStatus('All skins cleared successfully', 'success');
            refreshUploadedSkins();
            updateCurrentSkinDisplay();
        } else {
            showStatus('Failed to clear skins: ' + result.error, 'error');
        }
    } catch (error) {
        console.error('Failed to clear skins:', error);
        showStatus('Failed to clear skins: ' + error.message, 'error');
    }
}

/**
 * Load a specific skin
 */
async function loadSkin(skinName) {
    try {
        const result = await window.electronAPI.loadSkin(skinName);
        if (result.success) {
            showStatus(`Skin "${skinName}" loaded successfully`, 'success');
            updateCurrentSkinDisplay();
            // Save the skin choice to settings
            await saveLastUsedSkin(skinName);
        } else {
            showStatus('Failed to load skin: ' + result.error, 'error');
        }
    } catch (error) {
        console.error('Failed to load skin:', error);
        showStatus('Failed to load skin: ' + error.message, 'error');
    }
}

/**
 * Delete a specific skin
 */
async function deleteSkin(skinName) {
    if (!confirm(`Are you sure you want to delete skin "${skinName}"? This cannot be undone.`)) {
        return;
    }
    
    try {
        const result = await window.electronAPI.deleteSkin(skinName);
        if (result.success) {
            showStatus(`Skin "${skinName}" deleted successfully`, 'success');
            refreshUploadedSkins();
            updateCurrentSkinDisplay();
        } else {
            showStatus('Failed to delete skin: ' + result.error, 'error');
        }
    } catch (error) {
        console.error('Failed to delete skin:', error);
        showStatus('Failed to delete skin: ' + error.message, 'error');
    }
}

/**
 * Refresh available ports
 */
async function refreshAvailablePorts() {
    if (!elements.portSelect) return;
    
    try {
        const ports = await window.electronAPI.getAvailablePorts();
        
        // Clear existing options
        elements.portSelect.innerHTML = '<option value="">Select ESP32 Port...</option>';
        
        // Add ports
        ports.forEach(port => {
            const option = document.createElement('option');
            option.value = port.path;
            option.textContent = `${port.path} - ${port.manufacturer}`;
            if (port.isESP32Likely) {
                option.textContent += ' (ESP32)';
            }
            elements.portSelect.appendChild(option);
        });
        
        if (ports.length === 0) {
            const option = document.createElement('option');
            option.textContent = 'No serial ports found';
            option.disabled = true;
            elements.portSelect.appendChild(option);
        }
        
    } catch (error) {
        console.error('Failed to refresh ports:', error);
    }
}

/**
 * Handle connection/disconnection
 */
async function handleConnection() {
    const isConnected = elements.connectionStatus?.querySelector('.status-dot')?.classList.contains('connected');
    
    if (isConnected) {
        // Disconnect
        try {
            await window.electronAPI.disconnect();
            updateConnectionStatus(false, null);
        } catch (error) {
            console.error('Disconnect failed:', error);
        }
    } else {
        // Connect
        const selectedPort = elements.portSelect?.value;
        if (!selectedPort) {
            alert('Please select a port first');
            return;
        }
        
        try {
            // Show connecting status
            updateConnectionStatus('connecting', selectedPort);
            elements.connectBtn.disabled = true;
            elements.connectBtn.textContent = 'Connecting...';
            
            const result = await window.electronAPI.connect(selectedPort);
            if (result.success) {
                updateConnectionStatus(true, selectedPort);
                updateCurrentSkinDisplay();
                // Restore last used skin when connected
                await restoreLastUsedSkin();
            } else {
                updateConnectionStatus(false, null);
                showStatus('Connection failed: ' + result.error, 'error');
            }
        } catch (error) {
            console.error('Connection failed:', error);
            updateConnectionStatus(false, null);
            showStatus('Connection failed: ' + error.message, 'error');
        } finally {
            elements.connectBtn.disabled = false;
        }
    }
}

/**
 * Update connection status UI
 */
function updateConnectionStatus(connected, port) {
    if (!elements.connectionStatus) return;
    
    const statusDot = elements.connectionStatus.querySelector('.status-dot');
    const statusText = elements.connectionStatus.querySelector('.status-text');
    
    if (connected === 'connecting') {
        statusDot?.classList.remove('connected', 'disconnected');
        statusDot?.classList.add('connecting');
        statusText.textContent = `Connecting to ${port}...`;
        elements.connectBtn.textContent = 'Connecting...';
    } else if (connected) {
        statusDot?.classList.remove('disconnected', 'connecting');
        statusDot?.classList.add('connected');
        statusText.textContent = `Connected - ${port}`;
        elements.connectBtn.textContent = 'Disconnect';
    } else {
        statusDot?.classList.remove('connected', 'connecting');
        statusDot?.classList.add('disconnected');
        statusText.textContent = 'Disconnected';
        elements.connectBtn.textContent = 'Connect';
    }
    
    validateTransferForm();
}

/**
 * Update file selection UI
 */
function updateFileSelectionUI() {
    if (selectedTransferFile) {
        elements.fileSelectionStatus.style.display = 'flex';
    } else {
        elements.fileSelectionStatus.style.display = 'none';
    }
}

/**
 * Update current skin display
 */
async function updateCurrentSkinDisplay() {
    if (!elements.currentSkinName) return;
    
    try {
        // Check for last used skin in local storage first
        const lastUsedSkin = await getLastUsedSkin();
        
        // Get available skins from ESP32
        const uploadedSkins = await window.electronAPI.getUploadedSkins();
        
        // Check if the last used skin is still available
        const currentSkin = uploadedSkins.find(s => s.name === lastUsedSkin);
        
        if (currentSkin && lastUsedSkin !== 'stock') {
            elements.currentSkinName.textContent = `${currentSkin.name} (Active)`;
            updateActiveSkinPreview(currentSkin.name);
        } else {
            elements.currentSkinName.textContent = 'Stock (Default)';
            updateActiveSkinPreview('stock');
        }
    } catch (error) {
        console.error('Failed to get current skin:', error);
        // Check local storage as fallback
        const lastUsedSkin = await getLastUsedSkin();
        if (lastUsedSkin && lastUsedSkin !== 'stock') {
            elements.currentSkinName.textContent = `${lastUsedSkin} (Active)`;
            updateActiveSkinPreview(lastUsedSkin);
        } else {
            elements.currentSkinName.textContent = 'Stock (Default)';
            updateActiveSkinPreview('stock');
        }
    }
}

/**
 * Update active skin preview
 */
async function updateActiveSkinPreview(skinName) {
    if (!elements.activeSkinPreview) return;
    
    try {
        if (skinName === 'stock') {
            elements.activeSkinPreview.innerHTML = '<div class="preview-placeholder">🐱 Stock Skin</div>';
            return;
        }
        
        const result = await window.electronAPI.getSkinPreview(skinName);
        if (result.success && result.previewPath) {
            // Show actual preview image
            elements.activeSkinPreview.innerHTML = `
                <img src="file://${result.previewPath}" alt="${skinName} preview" class="preview-image" 
                     onerror="this.parentElement.innerHTML='<div class=\\"preview-placeholder\\">🎨 ${skinName}</div>'">
            `;
        } else {
            // Fallback to placeholder with emoji
            elements.activeSkinPreview.innerHTML = `<div class="preview-placeholder">🎨 ${skinName}</div>`;
        }
    } catch (error) {
        console.error('Failed to load skin preview:', error);
        elements.activeSkinPreview.innerHTML = `<div class="preview-placeholder">❓ ${skinName}</div>`;
    }
}

/**
 * Reset to stock skin
 */
async function resetToStock() {
    try {
        const result = await window.electronAPI.resetToStock();
        if (result.success) {
            showStatus('Reset to stock skin successfully', 'success');
            updateCurrentSkinDisplay();
            // Save the stock skin choice
            await saveLastUsedSkin('stock');
        } else {
            showStatus('Failed to reset to stock: ' + result.error, 'error');
        }
    } catch (error) {
        console.error('Failed to reset to stock:', error);
        showStatus('Failed to reset to stock: ' + error.message, 'error');
    }
}

// Listen for connection status changes from main process
window.electronAPI?.onConnectionChange?.((status) => {
    updateConnectionStatus(status.connected, status.port);
    // Restore skin when connection is established
    if (status.connected) {
        restoreLastUsedSkin();
    }
});

// Handle upload progress updates
window.electronAPI?.onUploadProgress?.((progress) => {
    updateProgress(progress.percentage || 0, progress.message || 'Processing...');
});

/**
 * Settings Modal Functions
 */
function openSettings() {
    if (elements.settingsModal) {
        elements.settingsModal.classList.add('show');
        elements.settingsModal.style.display = 'flex';
    }
}

function closeSettings() {
    if (elements.settingsModal) {
        elements.settingsModal.classList.remove('show');
        elements.settingsModal.style.display = 'none';
    }
}

async function applySettings() {
    try {
        const settings = {
            showCpu: document.getElementById('showCpu')?.checked,
            showRam: document.getElementById('showRam')?.checked,
            showWpm: document.getElementById('showWpm')?.checked,
            showTime: document.getElementById('showTime')?.checked,
            timeFormat: document.getElementById('timeFormat')?.value,
            sleepTimeout: document.getElementById('sleepTimeout')?.value
        };
        
        const result = await window.electronAPI.applySettings(settings);
        if (result.success) {
            showStatus('Settings applied successfully', 'success');
        } else {
            showStatus('Failed to apply settings: ' + result.error, 'error');
        }
    } catch (error) {
        console.error('Failed to apply settings:', error);
        showStatus('Failed to apply settings: ' + error.message, 'error');
    }
}

async function saveSettings() {
    try {
        await applySettings();
        closeSettings();
    } catch (error) {
        console.error('Failed to save settings:', error);
    }
}

function resetSettings() {
    // Reset to default values
    const defaults = {
        showCpu: true,
        showRam: true,
        showWpm: true,
        showTime: true,
        timeFormat: '12',
        sleepTimeout: 5
    };
    
    Object.keys(defaults).forEach(key => {
        const element = document.getElementById(key);
        if (element) {
            if (element.type === 'checkbox') {
                element.checked = defaults[key];
            } else {
                element.value = defaults[key];
            }
        }
    });
}

/**
 * Stats Update Functions
 */
function startStatsUpdates() {
    updateStats();
    setInterval(updateStats, 2000); // Update every 2 seconds
}

/**
 * Setup real-time stats event listeners
 */
function setupStatsEventListeners() {
    console.log('🔧 Setting up real-time stats event listeners');
    
    // Add debug counters
    window.statsDebug = {
        systemStatsReceived: 0,
        typingStatsReceived: 0,
        lastSystemStatsTime: 0,
        lastTypingStatsTime: 0,
        fallbackPollingUsed: 0
    };
    
    // Listen for real-time system stats
    window.electronAPI?.onSystemStats?.((stats) => {
        window.statsDebug.systemStatsReceived++;
        window.statsDebug.lastSystemStatsTime = Date.now();
        console.log(`📊 Real-time system stats received (#${window.statsDebug.systemStatsReceived}):`, stats);
        
        if (stats && typeof stats === 'object') {
            // Track last update time to prevent polling conflicts
            window.lastStatsUpdate = Date.now();
            
            // Validate and update CPU
            if (typeof stats.cpu === 'number' && !isNaN(stats.cpu) && elements.cpuValue) {
                elements.cpuValue.textContent = `${Math.round(stats.cpu)}%`;
                console.log(`✅ CPU updated to: ${Math.round(stats.cpu)}%`);
            } else {
                console.warn('⚠️ Invalid CPU value received:', stats.cpu);
            }
            // Validate and update RAM
            if (typeof stats.memory === 'number' && !isNaN(stats.memory) && elements.ramValue) {
                elements.ramValue.textContent = `${Math.round(stats.memory)}%`;
                console.log(`✅ RAM updated to: ${Math.round(stats.memory)}%`);
            } else {
                console.warn('⚠️ Invalid memory value received:', stats.memory);
            }
        } else {
            console.warn('⚠️ Invalid system stats object received:', stats);
        }
    });
    
    // Listen for real-time typing stats
    window.electronAPI?.onTypingStats?.((stats) => {
        window.statsDebug.typingStatsReceived++;
        window.statsDebug.lastTypingStatsTime = Date.now();
        console.log(`⌨️ Real-time typing stats received (#${window.statsDebug.typingStatsReceived}):`, stats);
        
        if (stats && typeof stats === 'object' && elements.wpmValue) {
            // Track last update time to prevent polling conflicts
            window.lastStatsUpdate = Date.now();
            
            // Validate WPM value and preserve it if valid
            const wpm = typeof stats.wpm === 'number' && !isNaN(stats.wpm) ? stats.wpm : 0;
            console.log(`🔢 Processing WPM: ${wpm} (valid: ${wpm > 0})`);
            elements.wpmValue.textContent = `${Math.round(wpm)} WPM`;
            
            // Store the last valid WPM to prevent it from being overwritten
            if (wpm > 0) {
                window.lastValidWPM = wpm;
                window.lastValidWPMTime = Date.now();
                console.log(`💾 Stored valid WPM: ${wpm}`);
            }
        } else {
            console.warn('⚠️ Invalid typing stats received:', stats);
        }
    });
}

async function updateStats() {
    try {
        // Update time only - real-time events handle stats updates
        updateTime();
        
        // Fallback stats update only if real-time events aren't working
        // Check if we haven't received recent updates
        const now = Date.now();
        if (!window.lastStatsUpdate || (now - window.lastStatsUpdate) > 5000) {
            window.statsDebug.fallbackPollingUsed++;
            console.log(`📊 Using fallback stats polling (#${window.statsDebug.fallbackPollingUsed}) - real-time events may not be working`);
            console.log('🔍 Debug info:', window.statsDebug);
            
            // Get system stats as fallback
            try {
                const stats = await window.electronAPI.getSystemStats();
                if (stats && typeof stats === 'object') {
                    if (typeof stats.cpu === 'number' && !isNaN(stats.cpu) && elements.cpuValue) {
                        elements.cpuValue.textContent = `${Math.round(stats.cpu)}%`;
                    }
                    if (typeof stats.memory === 'number' && !isNaN(stats.memory) && elements.ramValue) {
                        elements.ramValue.textContent = `${Math.round(stats.memory)}%`;
                    }
                }
            } catch (sysError) {
                console.warn('System stats fallback failed:', sysError);
            }
            
            // Get typing stats as fallback, but preserve valid WPM if available
            try {
                const typingStats = await window.electronAPI.getTypingStats();
                if (typingStats && typeof typingStats === 'object' && elements.wpmValue) {
                    const wpm = typeof typingStats.wpm === 'number' && !isNaN(typingStats.wpm) ? typingStats.wpm : 0;
                    
                    // Only update if we have a valid WPM or no previous valid WPM exists
                    if (wpm > 0 || !window.lastValidWPM) {
                        elements.wpmValue.textContent = `${Math.round(wpm)} WPM`;
                        if (wpm > 0) {
                            window.lastValidWPM = wpm;
                        }
                    } else if (window.lastValidWPM) {
                        // Preserve the last valid WPM if current is 0 but we had a recent valid value
                        const timeSinceLastValid = Date.now() - (window.lastValidWPMTime || 0);
                        if (timeSinceLastValid < 10000) { // Keep valid WPM for 10 seconds
                            elements.wpmValue.textContent = `${Math.round(window.lastValidWPM)} WPM`;
                        } else {
                            elements.wpmValue.textContent = '0 WPM';
                        }
                    }
                }
            } catch (typingError) {
                console.warn('Typing stats fallback failed:', typingError);
                // Preserve last valid WPM on error
                if (window.lastValidWPM) {
                    const timeSinceLastValid = Date.now() - (window.lastValidWPMTime || 0);
                    if (timeSinceLastValid < 10000) {
                        elements.wpmValue.textContent = `${Math.round(window.lastValidWPM)} WPM`;
                    }
                }
            }
        }
    } catch (error) {
        console.error('Failed to update stats:', error);
    }
}

function updateTime() {
    if (!elements.timeValue) return;
    
    const now = new Date();
    const timeFormat = document.getElementById('timeFormat')?.value || '12';
    
    let timeString;
    if (timeFormat === '24') {
        timeString = now.toLocaleTimeString('en-US', { 
            hour: '2-digit', 
            minute: '2-digit',
            hour12: false 
        });
    } else {
        timeString = now.toLocaleTimeString('en-US', { 
            hour: 'numeric', 
            minute: '2-digit',
            hour12: true 
        });
    }
    
    elements.timeValue.textContent = timeString;
}

/**
 * Skin Persistence Functions
 */
async function saveLastUsedSkin(skinName) {
    try {
        localStorage.setItem('lastUsedSkin', skinName);
        console.log(`💾 Saved last used skin: ${skinName}`);
    } catch (error) {
        console.error('Failed to save last used skin:', error);
    }
}

async function getLastUsedSkin() {
    try {
        return localStorage.getItem('lastUsedSkin') || 'stock';
    } catch (error) {
        console.error('Failed to get last used skin:', error);
        return 'stock';
    }
}

async function restoreLastUsedSkin() {
    try {
        const lastSkin = await getLastUsedSkin();
        console.log(`🔄 Attempting to restore last used skin: ${lastSkin}`);
        
        if (lastSkin && lastSkin !== 'stock') {
            // Check if ESP32 is connected before trying to load skin
            const isConnected = elements.connectionStatus?.querySelector('.status-dot')?.classList.contains('connected');
            if (isConnected) {
                console.log(`📡 ESP32 connected, loading skin: ${lastSkin}`);
                const result = await window.electronAPI.loadSkin(lastSkin);
                if (result.success) {
                    console.log(`✅ Successfully restored skin: ${lastSkin}`);
                    updateCurrentSkinDisplay();
                } else {
                    console.warn(`⚠️ Failed to restore skin ${lastSkin}, falling back to stock`);
                    await saveLastUsedSkin('stock');
                }
            } else {
                console.log(`📡 ESP32 not connected, will restore skin when connected`);
            }
        }
    } catch (error) {
        console.error('Failed to restore last used skin:', error);
    }
}

// Export functions for global access
window.loadSkin = loadSkin;
window.deleteSkin = deleteSkin;

// Debug function for troubleshooting stats issues
window.debugStats = function() {
    console.log('🔍 STATS DEBUG REPORT');
    console.log('====================');
    console.log('Real-time events:', window.statsDebug);
    console.log('Last stats update:', window.lastStatsUpdate ? new Date(window.lastStatsUpdate).toLocaleTimeString() : 'Never');
    console.log('Last valid WPM:', window.lastValidWPM || 'None');
    console.log('Current displayed values:');
    console.log('  CPU:', elements.cpuValue?.textContent || 'N/A');
    console.log('  RAM:', elements.ramValue?.textContent || 'N/A');
    console.log('  WPM:', elements.wpmValue?.textContent || 'N/A');
    console.log('  Time:', elements.timeValue?.textContent || 'N/A');
    
    // Test manual stats fetch
    console.log('🧪 Testing manual stats fetch...');
    Promise.all([
        window.electronAPI.getSystemStats().then(stats => {
            console.log('✅ Manual system stats:', stats);
            return stats;
        }).catch(err => {
            console.error('❌ Manual system stats failed:', err);
            return null;
        }),
        window.electronAPI.getTypingStats().then(stats => {
            console.log('✅ Manual typing stats:', stats);
            return stats;
        }).catch(err => {
            console.error('❌ Manual typing stats failed:', err);
            return null;
        })
    ]).then(([sysStats, typingStats]) => {
        console.log('🏁 Manual fetch complete');
        if (sysStats) {
            console.log('System stats validation:', {
                cpu: typeof sysStats.cpu,
                memory: typeof sysStats.memory,
                cpuValid: typeof sysStats.cpu === 'number' && !isNaN(sysStats.cpu),
                memoryValid: typeof sysStats.memory === 'number' && !isNaN(sysStats.memory)
            });
        }
        if (typingStats) {
            console.log('Typing stats validation:', {
                wpm: typeof typingStats.wpm,
                wpmValid: typeof typingStats.wpm === 'number' && !isNaN(typingStats.wpm)
            });
        }
    });
};
