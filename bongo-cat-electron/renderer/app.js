// DOM elements
const connectionStatus = document.getElementById('connectionStatus');
const portSelect = document.getElementById('portSelect');
const connectBtn = document.getElementById('connectBtn');
const refreshBtn = document.getElementById('refreshBtn');
const connectionInfo = document.getElementById('connectionInfo');

const settingsBtn = document.getElementById('settingsBtn');
const settingsModal = document.getElementById('settingsModal');
const closeSettings = document.getElementById('closeSettings');
const applySettings = document.getElementById('applySettings');
const saveSettings = document.getElementById('saveSettings');
const resetSettings = document.getElementById('resetSettings');

// V2 Skin management elements
const skinSelect = document.getElementById('skinSelect');
const applySkinBtn = document.getElementById('applySkinBtn');
const skinStatus = document.getElementById('skinStatus');
const refreshSkinsBtn = document.getElementById('refreshSkinsBtn');
const resetToStockBtn = document.getElementById('resetToStockBtn');

// V2 Skin upload elements
const uploadArea = document.getElementById('uploadArea');
const selectSkinBtn = document.getElementById('selectSkinBtn');
const uploadBtn = document.getElementById('uploadBtn');
const clearUploadBtn = document.getElementById('clearUploadBtn');
const uploadProgress = document.getElementById('uploadProgress');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');


// Stat display elements
const wpmValue = document.getElementById('wpmValue');
const cpuValue = document.getElementById('cpuValue');
const ramValue = document.getElementById('ramValue');
const timeValue = document.getElementById('timeValue');

// Setting elements
const showCpu = document.getElementById('showCpu');
const showRam = document.getElementById('showRam');
const showWpm = document.getElementById('showWpm');
const showTime = document.getElementById('showTime');
const timeFormat = document.getElementById('timeFormat');
const sleepTimeout = document.getElementById('sleepTimeout');

// Application state
let isConnected = false;
let currentPort = null;

// Initialize the application
async function initializeApp() {
    try {
        const platform = await window.electronAPI.getPlatform();
        const version = await window.electronAPI.getAppVersion();
        

        
        // Load settings
        await loadSettings();
        
        // Refresh serial ports
        await refreshSerialPorts();
        
        // Set up event listeners
        setupEventListeners();
        
        // Update time display
        updateTimeDisplay();
        setInterval(updateTimeDisplay, 1000);
        

        
    } catch (error) {
        console.error('Failed to initialize app:', error);

    }
}

// Set up event listeners
function setupEventListeners() {
    // Connection controls
    connectBtn.addEventListener('click', toggleConnection);
    refreshBtn.addEventListener('click', refreshSerialPorts);
    

    
    // Settings modal
    settingsBtn.addEventListener('click', showSettings);
    closeSettings.addEventListener('click', hideSettings);
    applySettings.addEventListener('click', applyAppSettings);
    saveSettings.addEventListener('click', saveAppSettings);
    resetSettings.addEventListener('click', resetAppSettings);
    
    // V2 Skin management
    applySkinBtn.addEventListener('click', applySkin);
    refreshSkinsBtn.addEventListener('click', refreshAvailableSkins);
    resetToStockBtn.addEventListener('click', resetToStockSkin);
    
    // V2 Skin upload
    setupFileUpload();
    
    // Close modal when clicking outside
    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) {
            hideSettings();
        }
    });
    
    // Electron API event listeners
    window.electronAPI.onConnectionChange((event, data) => {
        updateConnectionStatus(data.connected, data.port);
    });
    
    window.electronAPI.onSystemStats((event, stats) => {
        updateSystemStats(stats);
    });
    
    window.electronAPI.onTypingStats((event, stats) => {

        updateTypingStats(stats);
    });
    
    window.electronAPI.onKeyboardFallback((event, data) => {
        console.log('⚠️ Keyboard fallback mode activated');

    });
    
    window.electronAPI.onSerialData((event, data) => {

    });
    
    window.electronAPI.onShowSettings(() => {
        showSettings();
    });
}

// Refresh available serial ports
async function refreshSerialPorts() {
    try {

        const ports = await window.electronAPI.getSerialPorts();
        
        // Clear existing options
        portSelect.innerHTML = '<option value="">Select ESP32 Port...</option>';
        
        // Add available ports
        ports.forEach(port => {
            const option = document.createElement('option');
            option.value = port.path;
            option.textContent = `${port.path} - ${port.manufacturer || 'Unknown'}`;
            portSelect.appendChild(option);
        });
        

        
    } catch (error) {
        console.error('Failed to refresh ports:', error);

    }
}

// Toggle device connection
async function toggleConnection() {
    try {
        if (isConnected) {
            // Disconnect
            await window.electronAPI.disconnectDevice();

        } else {
            // Connect
            const selectedPort = portSelect.value;
            if (!selectedPort) {

                return;
            }
            

            const result = await window.electronAPI.connectToDevice(selectedPort);
            
            if (result.success) {
                currentPort = selectedPort;

            } else {

            }
        }
    } catch (error) {
        console.error('Connection error:', error);

    }
}

// Update connection status UI
function updateConnectionStatus(connected, port) {
    isConnected = connected;
    currentPort = port;
    
    const statusDot = connectionStatus.querySelector('.status-dot');
    const statusText = connectionStatus.querySelector('.status-text');
    
    if (connected) {
        statusDot.className = 'status-dot connected';
        statusText.textContent = `Connected to ${port}`;
        connectBtn.textContent = 'Disconnect';
        connectBtn.className = 'btn btn-danger';
        connectionInfo.innerHTML = `<p>Connected to ESP32 on port ${port}</p>`;
    } else {
        statusDot.className = 'status-dot disconnected';
        statusText.textContent = 'Disconnected';
        connectBtn.textContent = 'Connect';
        connectBtn.className = 'btn btn-primary';
        connectionInfo.innerHTML = '<p>Select a port and click Connect to start monitoring</p>';
    }
}



// Update system stats display
function updateSystemStats(stats) {
    if (stats.cpu !== undefined) {
        cpuValue.textContent = `${Math.round(stats.cpu)}%`;
    }
    if (stats.memory !== undefined) {
        ramValue.textContent = `${Math.round(stats.memory)}%`;
    }
}

// Update typing stats display
function updateTypingStats(stats) {

    if (stats.wpm !== undefined) {
        const wpmText = `${Math.round(stats.wpm)} WPM`;

        wpmValue.textContent = wpmText;
    } else {

    }
}

// Update time display
function updateTimeDisplay() {
    const now = new Date();
    const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    timeValue.textContent = timeString;
}

// Settings management
function showSettings() {
    settingsModal.classList.add('show');
}

function hideSettings() {
    settingsModal.classList.remove('show');
}

async function loadSettings() {
    try {
        const settings = await window.electronAPI.getSettings();
        
        // Display settings
        showCpu.checked = settings.showCpu !== false; // default true
        showRam.checked = settings.showRam !== false; // default true
        showWpm.checked = settings.showWpm !== false; // default true
        showTime.checked = settings.showTime !== false; // default true
        timeFormat.value = settings.timeFormat || '24'; // default 24-hour
        sleepTimeout.value = settings.sleepTimeout || 5; // default 5 minutes
        
    } catch (error) {
        console.error('Failed to load settings:', error);

    }
}

async function applyAppSettings() {
    try {
        // Validate electronAPI is available
        if (!window.electronAPI) {
            throw new Error('electronAPI not available. Check preload script.');
        }
        
        if (!window.electronAPI.applySettings) {
            throw new Error('applySettings method not available in electronAPI.');
        }
        
        // Show applying state
        const applyBtn = document.getElementById('applySettings');
        const originalText = applyBtn.textContent;
        applyBtn.textContent = 'Applying...';
        applyBtn.disabled = true;
        
        const settings = {
            showCpu: showCpu.checked,
            showRam: showRam.checked,
            showWpm: showWpm.checked,
            showTime: showTime.checked,
            timeFormat: timeFormat.value,
            sleepTimeout: parseInt(sleepTimeout.value)
        };
        
        console.log('Attempting to apply settings:', settings);
        await window.electronAPI.applySettings(settings);
        
        // Show success state briefly
        applyBtn.textContent = 'Applied!';
        setTimeout(() => {
            applyBtn.textContent = originalText;
            applyBtn.disabled = false;
        }, 1000);
        
    } catch (error) {
        console.error('Failed to apply settings:', error);
        console.error('Error details:', {
            message: error.message,
            stack: error.stack,
            name: error.name
        });
        
        // Reset button state on error
        const applyBtn = document.getElementById('applySettings');
        applyBtn.textContent = 'Apply';
        applyBtn.disabled = false;
        alert(`Failed to apply settings. Error: ${error.message}\nCheck console for details.`);
    }
}

async function saveAppSettings() {
    try {
        // Show saving state
        const saveBtn = document.getElementById('saveSettings');
        const originalText = saveBtn.textContent;
        saveBtn.textContent = 'Saving...';
        saveBtn.disabled = true;
        
        const settings = {
            showCpu: showCpu.checked,
            showRam: showRam.checked,
            showWpm: showWpm.checked,
            showTime: showTime.checked,
            timeFormat: timeFormat.value,
            sleepTimeout: parseInt(sleepTimeout.value)
        };
        
        await window.electronAPI.saveSettings(settings);
        
        // Show success state briefly
        saveBtn.textContent = 'Saved!';
        setTimeout(() => {
            saveBtn.textContent = originalText;
            saveBtn.disabled = false;
            hideSettings();
        }, 1000);
        
    } catch (error) {
        console.error('Failed to save settings:', error);
        
        // Reset button state on error
        const saveBtn = document.getElementById('saveSettings');
        saveBtn.textContent = 'Save Settings';
        saveBtn.disabled = false;
        alert('Failed to save settings. Please try again.');
    }
}

async function resetAppSettings() {
    try {
        await window.electronAPI.resetSettings();
        await loadSettings(); // Reload the reset settings

        
    } catch (error) {
        console.error('Failed to reset settings:', error);

    }
}





// V2 Skin Management Functions
async function refreshAvailableSkins() {
    try {
        if (!isConnected) {
            updateSkinStatus('Connect to ESP32 first', 'error');
            return;
        }
        
        updateSkinStatus('Checking available skins...', 'info');
        
        // Clear current options except stock
        while (skinSelect.children.length > 1) {
            skinSelect.removeChild(skinSelect.lastChild);
        }
        
        // Request list from device and parse response
        const skins = await listSkinsFromDevice();
        
        if (skins.length === 0) {
            updateSkinStatus('No skins installed', 'info');
        } else {
            skins.forEach(name => {
                const option = document.createElement('option');
                option.value = name;
                option.textContent = name;
                skinSelect.appendChild(option);
            });
            updateSkinStatus('Available skins refreshed', 'success');
        }
        
    } catch (error) {
        console.error('Failed to refresh skins:', error);
        updateSkinStatus('Failed to refresh skins', 'error');
    }
}

async function applySkin() {
    try {
        if (!isConnected) {
            updateSkinStatus('Connect to ESP32 first', 'error');
            return;
        }
        
        const selectedSkin = skinSelect.value;
        if (!selectedSkin) {
            updateSkinStatus('No skin selected', 'error');
            return;
        }
        
        updateSkinStatus(`Applying ${selectedSkin}...`, 'info');
        applySkinBtn.disabled = true;
        applySkinBtn.textContent = 'Applying...';
        
        let command;
        if (selectedSkin === 'stock') {
            command = 'SKIN_LOAD_STOCK';
        } else {
            command = `SKIN_LOAD:${selectedSkin}`;
        }
        
        await window.electronAPI.sendSerialCommand(command);
        
        // Wait for explicit success or failure from ESP32
        await waitForSkinLoadResult(selectedSkin, 10000);
        
        // Optionally request status (non-blocking)
        window.electronAPI.sendSerialCommand('SKIN_STATUS');
        
        updateSkinStatus(`Successfully applied ${selectedSkin}`, 'success');
        
    } catch (error) {
        console.error('Failed to apply skin:', error);
        updateSkinStatus('Failed to apply skin', 'error');
    } finally {
        applySkinBtn.disabled = false;
        applySkinBtn.textContent = 'Apply Skin';
    }
}

async function resetToStockSkin() {
    try {
        if (!isConnected) {
            updateSkinStatus('Connect to ESP32 first', 'error');
            return;
        }
        
        updateSkinStatus('Resetting to stock skin...', 'info');
        resetToStockBtn.disabled = true;
        resetToStockBtn.textContent = 'Resetting...';
        
        await window.electronAPI.sendSerialCommand('SKIN_LOAD_STOCK');
        
        // Update UI
        skinSelect.value = 'stock';
        
        await new Promise(resolve => setTimeout(resolve, 1500));
        updateSkinStatus('Reset to stock skin', 'success');
        
    } catch (error) {
        console.error('Failed to reset to stock:', error);
        updateSkinStatus('Failed to reset to stock', 'error');
    } finally {
        resetToStockBtn.disabled = false;
        resetToStockBtn.textContent = '🏠 Reset to Stock';
    }
}

function updateSkinStatus(message, type = 'info') {
    const skinInfo = skinStatus.querySelector('.skin-info');
    skinInfo.textContent = message;
    
    // Remove all status classes
    skinStatus.classList.remove('success', 'error', 'info');
    
    // Add appropriate class
    if (type !== 'info') {
        skinStatus.classList.add(type);
    }
}

// V2 Skin Upload Functions
let selectedSkinFiles = null;
let availablePngFiles = [];
let spriteMapping = {};

// Required sprite definitions (matches ESP32 sprite_paths array)
const REQUIRED_SPRITES = [
    { category: "body", name: "standardbody1", description: "Main body sprite" },
    { category: "body", name: "bodyeartwitch", description: "Body with ear twitch animation" },
    { category: "face", name: "stock_face", description: "Default/neutral face" },
    { category: "face", name: "happy_face", description: "Happy/streak mode face" },
    { category: "face", name: "blink_face", description: "Blinking animation face" },
    { category: "face", name: "sleepy_face", description: "Sleepy/idle face" },
    { category: "paws", name: "leftpawdown", description: "Left paw pressing down" },
    { category: "paws", name: "rightpawdown", description: "Right paw pressing down" },
    { category: "paws", name: "twopawsup", description: "Both paws raised up" },
    { category: "effects", name: "left_click_effect", description: "Left click visual effect (fast typing only)" },
    { category: "effects", name: "right_click_effect", description: "Right click visual effect (fast typing only)" },
    { category: "effects", name: "sleepy1", description: "Sleep effect frame 1" },
    { category: "effects", name: "sleepy2", description: "Sleep effect frame 2" },
    { category: "effects", name: "sleepy3", description: "Sleep effect frame 3" },
    { category: "table", name: "table1", description: "Table/desk surface" }
];

function setupFileUpload() {
    // Create hidden file input for folder selection
    const folderInput = document.createElement('input');
    folderInput.type = 'file';
    folderInput.webkitdirectory = true;
    folderInput.multiple = true;
    folderInput.className = 'hidden-file-input';
    document.body.appendChild(folderInput);
    
    // Create hidden file input for ZIP/PNG files
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.zip,.png';
    fileInput.multiple = true;
    fileInput.className = 'hidden-file-input';
    document.body.appendChild(fileInput);
    
    // File selection button - show options
    selectSkinBtn.addEventListener('click', () => {
        showFileSelectionMenu();
    });
    
    // File input changes
    folderInput.addEventListener('change', (e) => {
        handleFileSelection(e.target.files);
    });
    
    fileInput.addEventListener('change', (e) => {
        // Close file selection menu if it's open
        const menu = document.querySelector('.file-selection-menu');
        if (menu) {
            const debugInfo = menu.querySelector('.debug-info');
            if (debugInfo) {
                debugInfo.innerHTML = `ℹ️ Status: ${e.target.files.length} files selected, processing...`;
                debugInfo.style.background = '#d4edda';
            }
            
            setTimeout(() => {
                if (document.body.contains(menu)) {
                    document.body.removeChild(menu);
                }
                handleFileSelection(e.target.files);
            }, 500);
        } else {
            handleFileSelection(e.target.files);
        }
    });
    
    // Drag and drop events
    uploadArea.addEventListener('click', () => {
        showFileSelectionMenu();
    });
    
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    
    uploadArea.addEventListener('dragleave', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
    });
    
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        
        const files = Array.from(e.dataTransfer.files);
        handleFileSelection(files);
    });
    
    // Store references for later use
    window.folderInput = folderInput;
    window.fileInput = fileInput;
    
    // Upload and clear buttons
    uploadBtn.addEventListener('click', () => {
        console.log('🖱️ Upload button clicked!');
        uploadSkinToESP32();
    });
    clearUploadBtn.addEventListener('click', clearSelectedSkin);
    
    // Sprite mapping modal event listeners
    setupSpriteMappingModal();
}

// Show file selection menu
function showFileSelectionMenu() {
    // Remove any existing menu first
    const existingMenu = document.querySelector('.file-selection-menu');
    if (existingMenu) {
        document.body.removeChild(existingMenu);
    }
    
    const menu = document.createElement('div');
    menu.className = 'file-selection-menu';
    menu.innerHTML = `
        <div class="menu-overlay"></div>
        <div class="menu-content">
            <h3>📁 Choose Upload Method</h3>
            <div class="debug-info" style="background: #f0f8ff; padding: 0.5rem; margin: 1rem 0; border-radius: 4px; font-size: 0.8rem;">
                ℹ️ Status: Menu opened successfully
            </div>
            <div class="menu-options">
                <button class="menu-option" id="selectFolder">
                    🗂️ <span>Select Folder</span>
                    <small>Structured skin folder</small>
                </button>
                <button class="menu-option" id="selectPngs">
                    🎨 <span>Select PNG Files</span>
                    <small>Multiple PNG files for auto-mapping</small>
                </button>
                <button class="menu-option" id="selectZip">
                    📦 <span>Select ZIP File</span>
                    <small>Structured skin ZIP (auto-detected) or loose PNGs</small>
                </button>
            </div>
            <button class="menu-close">❌ Cancel</button>
        </div>
    `;
    
    document.body.appendChild(menu);
    
    // Add event listeners
    menu.querySelector('#selectFolder').addEventListener('click', () => {
        window.folderInput.click();
        document.body.removeChild(menu);
    });
    
    menu.querySelector('#selectZip').addEventListener('click', () => {
        console.log('📦 ZIP selection clicked');
        const zipInput = document.createElement('input');
        zipInput.type = 'file';
        zipInput.accept = '.zip';
        zipInput.addEventListener('change', async (e) => {
            console.log('📁 File input changed, files:', e.target.files.length);
            
            if (e.target.files.length > 0) {
                console.log('🔄 Starting ZIP processing...');
                
                // Show loading in menu - DON'T remove menu yet
                const menuContent = menu.querySelector('.menu-content');
                menuContent.innerHTML = `
                    <h3>📦 Processing ZIP File</h3>
                    <div class="loading-spinner">
                        <div class="spinner"></div>
                        <p>Extracting PNG files from ZIP...</p>
                        <p><small>File: ${e.target.files[0].name}</small></p>
                    </div>
                `;
                
                try {
                    console.log('🎯 Calling handleZipFile...');
                    await handleZipFile(e.target.files[0]);
                    console.log('✅ ZIP processing completed, removing menu...');
                    
                    // Only remove menu after successful processing
                    if (document.body.contains(menu)) {
                        document.body.removeChild(menu);
                    }
                } catch (error) {
                    console.error('❌ ZIP processing failed:', error);
                    menuContent.innerHTML = `
                        <h3>❌ ZIP Processing Failed</h3>
                        <p class="error-message">${error.message}</p>
                        <div style="margin-top: 1rem;">
                            <button class="menu-close" onclick="location.reload()">🔄 Reload App</button>
                            <button class="menu-close" onclick="document.body.removeChild(this.closest('.file-selection-menu'))" style="margin-left: 0.5rem;">❌ Close</button>
                        </div>
                    `;
                }
            } else {
                console.log('❌ No file selected, closing menu');
                if (document.body.contains(menu)) {
                    document.body.removeChild(menu);
                }
            }
        });
        zipInput.click();
    });
    
    menu.querySelector('#selectPngs').addEventListener('click', () => {
        const debugInfo = menu.querySelector('.debug-info');
        debugInfo.innerHTML = 'ℹ️ Status: Opening PNG file selector...';
        debugInfo.style.background = '#fff3cd';
        
        setTimeout(() => {
            window.fileInput.click();
        }, 100);
        
        // Don't close menu immediately - wait for file selection
    });
    
    menu.querySelector('.menu-close').addEventListener('click', () => {
        document.body.removeChild(menu);
    });
    
    menu.querySelector('.menu-overlay').addEventListener('click', () => {
        document.body.removeChild(menu);
    });
}

// Handle ZIP file upload
async function handleZipFile(zipFile) {
    console.log('📦 Processing ZIP file:', zipFile.name, 'Size:', zipFile.size, 'bytes');
    
    try {
        // Load JSZip library (we'll need to add this to HTML)
        console.log('🔍 Checking JSZip availability...');
        if (typeof JSZip === 'undefined') {
            console.error('❌ JSZip not found!');
            console.error('This usually means:');
            console.error('1. No internet connection to load JSZip from CDN');
            console.error('2. Content Security Policy blocking external scripts');
            console.error('3. JSZip CDN is down');
            throw new Error('ZIP processing requires JSZip library. Please check your internet connection and try again.');
        }
        console.log('✅ JSZip is available');
        
        const zip = new JSZip();
        const zipData = await zip.loadAsync(zipFile);
        
        console.log('📁 ZIP contents:', Object.keys(zipData.files));
        
        // Analyze ZIP structure first
        const pngFilePaths = Object.keys(zipData.files).filter(path => 
            !zipData.files[path].dir && path.toLowerCase().endsWith('.png')
        );
        
        console.log(`🖼️ Found ${pngFilePaths.length} PNG files in ZIP`);
        
        if (pngFilePaths.length === 0) {
            throw new Error('No PNG files found in ZIP');
        }
        
        // Detect if this is a structured ZIP with standard skin folder layout
        const structureInfo = analyzeZipStructure(pngFilePaths);
        
        if (structureInfo.isStructured) {
            console.log('🗂️ ZIP contains structured skin folders, processing directly...');
            await handleStructuredZip(zipData, pngFilePaths, structureInfo);
        } else {
            console.log('🎨 ZIP contains loose PNG files, using auto-mapping...');
            await handleLooseZipPngs(zipData, pngFilePaths);
        }
        
    } catch (error) {
        console.error('❌ ZIP processing failed:', error);
        updateUploadStatus(`ZIP processing failed: ${error.message}`, 'error');
        throw error;
    }
}

// Analyze ZIP structure to determine if it follows standard skin folder layout
function analyzeZipStructure(pngFilePaths) {
    console.log('🔍 Analyzing ZIP structure...');
    
    // Standard skin structure: [skinName/]category/spritename.png
    // Categories: body, face, paws, effects, table
    const standardCategories = ['body', 'face', 'paws', 'effects', 'table'];
    const standardSprites = {
        body: ['standardbody1.png', 'bodyeartwitch.png'],
        face: ['stock_face.png', 'happy_face.png', 'blink_face.png', 'sleepy_face.png'],
        paws: ['leftpawdown.png', 'rightpawdown.png', 'twopawsup.png'],
        effects: ['left_click_effect.png', 'right_click_effect.png', 'sleepy1.png', 'sleepy2.png', 'sleepy3.png'],
        table: ['table1.png']
    };
    
    // Check for structured paths
    const structuredPaths = pngFilePaths.filter(path => path.includes('/'));
    
    if (structuredPaths.length === 0) {
        console.log('❌ No folder structure detected');
        return { isStructured: false };
    }
    
    // Analyze the structure patterns
    const pathAnalysis = {};
    let potentialSkinName = null;
    
    for (const path of structuredPaths) {
        const parts = path.split('/');
        
        if (parts.length === 2) {
            // Format: category/sprite.png
            const [category, sprite] = parts;
            if (standardCategories.includes(category.toLowerCase())) {
                if (!pathAnalysis[category]) pathAnalysis[category] = [];
                pathAnalysis[category].push(sprite.toLowerCase());
            }
        } else if (parts.length === 3) {
            // Format: skinName/category/sprite.png
            const [skinName, category, sprite] = parts;
            if (standardCategories.includes(category.toLowerCase())) {
                if (!potentialSkinName) potentialSkinName = skinName;
                if (!pathAnalysis[category]) pathAnalysis[category] = [];
                pathAnalysis[category].push(sprite.toLowerCase());
            }
        }
    }
    
    // Check if we have a reasonable match to standard structure
    const foundCategories = Object.keys(pathAnalysis);
    const categoryMatch = foundCategories.filter(cat => 
        standardCategories.includes(cat.toLowerCase())
    ).length;
    
    // Check for sprite name matches
    let spriteMatches = 0;
    let totalExpected = 0;
    
    for (const [category, expectedSprites] of Object.entries(standardSprites)) {
        totalExpected += expectedSprites.length;
        const foundSprites = pathAnalysis[category] || [];
        
        for (const expectedSprite of expectedSprites) {
            if (foundSprites.includes(expectedSprite.toLowerCase())) {
                spriteMatches++;
            }
        }
    }
    
    const matchPercentage = (spriteMatches / totalExpected) * 100;
    const isStructured = categoryMatch >= 3 && matchPercentage >= 60; // At least 3 categories and 60% sprite match
    
    console.log(`📊 Structure analysis: ${categoryMatch}/5 categories, ${spriteMatches}/${totalExpected} sprites (${matchPercentage.toFixed(1)}%)`);
    console.log(`🎯 Structured: ${isStructured ? 'YES' : 'NO'}`);
    
    return {
        isStructured,
        skinName: potentialSkinName,
        categories: pathAnalysis,
        matchPercentage,
        categoryCount: categoryMatch
    };
}

// Handle structured ZIP files (bypass mapping UI)
async function handleStructuredZip(zipData, pngFilePaths, structureInfo) {
    console.log('🗂️ Processing structured ZIP...');
    
    const structuredFiles = [];
    
    // Extract PNG files and create proper File objects with webkitRelativePath
    for (const filePath of pngFilePaths) {
        const file = zipData.files[filePath];
        const blob = await file.async('blob');
        
        // Create File object with proper path structure
        const fileName = filePath.split('/').pop();
        const pngFile = new File([blob], fileName, {
            type: 'image/png',
            lastModified: Date.now()
        });
        
        // Set the webkitRelativePath that organizeSkinFiles expects
        // If the ZIP already includes skin name, use as-is
        // Otherwise, create a default skin name
        let relativePath;
        
        if (structureInfo.skinName) {
            relativePath = filePath; // Use original path from ZIP
        } else {
            // Add default skin name if ZIP only has category/sprite.png structure
            const defaultSkinName = 'imported_skin';
            relativePath = `${defaultSkinName}/${filePath}`;
        }
        
        Object.defineProperty(pngFile, 'webkitRelativePath', {
            value: relativePath,
            writable: false
        });
        
        structuredFiles.push(pngFile);
    }
    
    console.log(`✅ Created ${structuredFiles.length} structured files`);
    
    // Process through the standard folder workflow
    const skinFiles = organizeSkinFiles(structuredFiles);
    
    if (!skinFiles) {
        console.log('❌ Failed to organize ZIP structure, falling back to mapping UI');
        updateUploadStatus('ZIP structure validation failed, please use mapping UI', 'warning');
        await handleLooseZipPngs(zipData, pngFilePaths);
        return;
    }
    
    // Success! Set up for direct upload
    selectedSkinFiles = skinFiles;
    console.log('✅ Setting selectedSkinFiles to:', selectedSkinFiles);
    console.log('📊 selectedSkinFiles categories:', Object.keys(selectedSkinFiles.categories));
    console.log('📊 Total files in selectedSkinFiles:', Object.values(selectedSkinFiles.categories).reduce((sum, files) => sum + files.length, 0));
    
    updateUploadStatus(`✅ Structured ZIP processed: ${skinFiles.name} (${Object.keys(skinFiles.categories).length} categories)`, 'success');
    uploadBtn.disabled = false;
    
    console.log('🎉 Structured ZIP ready for upload:', skinFiles.name);
    console.log('🔘 Upload button disabled state:', uploadBtn.disabled);
}

// Handle loose PNG files from ZIP (show mapping UI)
async function handleLooseZipPngs(zipData, pngFilePaths) {
    console.log('🎨 Processing loose PNGs from ZIP...');
    
    const pngFiles = [];
    
    // Extract PNG files
    for (const filePath of pngFilePaths) {
        const file = zipData.files[filePath];
        const blob = await file.async('blob');
        
        const fileName = filePath.split('/').pop();
        const pngFile = new File([blob], fileName, {
            type: 'image/png',
            lastModified: Date.now()
        });
        
        pngFiles.push(pngFile);
    }
    
    console.log(`✅ Extracted ${pngFiles.length} loose PNG files from ZIP`);
    
    // Convert to FileList-like object for mapping UI
    const fileListLike = {
        length: pngFiles.length,
        ...pngFiles
    };
    
    handleLoosePngFiles(fileListLike);
}

function setupSpriteMappingModal() {
    const modal = document.getElementById('spriteMappingModal');
    const closeBtn = document.getElementById('closeSpriteMapping');
    const autoMapBtn = document.getElementById('autoMapBtn');
    const clearMappingBtn = document.getElementById('clearMappingBtn');
    const confirmBtn = document.getElementById('confirmMappingBtn');
    
    // Close modal
    closeBtn.addEventListener('click', () => {
        modal.style.display = 'none';
    });
    
    // Close on backdrop click
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.style.display = 'none';
        }
    });
    
    // Auto-map all sprites
    autoMapBtn.addEventListener('click', () => {
        spriteMapping = autoMapSprites(availablePngFiles);
        generateSpriteMappingUI();
    });
    
    // Clear all mappings
    clearMappingBtn.addEventListener('click', () => {
        spriteMapping = {};
        generateSpriteMappingUI();
    });
    
    // Confirm mapping and proceed to upload
    confirmBtn.addEventListener('click', () => {
        const skinName = document.getElementById('customSkinName').value.trim();
        if (!skinName) {
            alert('Please enter a skin name');
            return;
        }
        
        const mappedCount = Object.keys(spriteMapping).length;
        if (mappedCount < 10) {
            alert('Please map at least 10 sprites before proceeding');
            return;
        }
        
        // Create skin files object compatible with existing upload system
        selectedSkinFiles = createSkinFilesFromMapping(skinName, spriteMapping);
        
        // Close modal and enable upload
        modal.style.display = 'none';
        updateUploadStatus(`Ready to upload: ${skinName} (${mappedCount}/15 sprites)`, 'success');
        uploadBtn.disabled = false;
    });
}

// Create skin files object from sprite mapping
function createSkinFilesFromMapping(skinName, mapping) {
    const categories = {};
    
    console.log('🔧 Creating skin files from mapping:', mapping);
    
    // Organize mapped files by category
    for (const [slotKey, file] of Object.entries(mapping)) {
        const [category, spriteName] = slotKey.split('/');
        
        if (!categories[category]) {
            categories[category] = [];
        }
        
        categories[category].push({
            file: file,
            name: `${spriteName}.png`
        });
        
        console.log(`📁 Added to ${category}: ${spriteName}.png (${file.name})`);
    }
    
    console.log('📊 Final categories structure:', categories);
    
    const skinFiles = {
        name: skinName,
        categories: categories,
        isCustomMapping: true // Flag to indicate this came from loose PNG mapping
    };
    
    console.log('✅ Created skin files object:', skinFiles);
    return skinFiles;
}

function handleFileSelection(files) {
    console.log('🔍 File selection debug:');
    console.log('- Files count:', files.length);
    console.log('- Files array:', Array.from(files));
    
    if (!files || files.length === 0) {
        console.log('❌ No files detected');
        updateUploadStatus('No files selected', 'error');
        return;
    }
    
    // Debug each file
    Array.from(files).forEach((file, index) => {
        console.log(`📄 File ${index}:`, {
            name: file.name,
            size: file.size,
            type: file.type,
            webkitRelativePath: file.webkitRelativePath,
            lastModified: file.lastModified
        });
    });
    
    // Check if files are structured (have webkitRelativePath) or loose PNGs
    const hasStructure = Array.from(files).some(file => 
        file.webkitRelativePath && file.webkitRelativePath.includes('/')
    );
    
    console.log('📁 Structure detection:', {
        hasStructure,
        structuredFiles: Array.from(files).filter(f => f.webkitRelativePath && f.webkitRelativePath.includes('/')).length,
        looseFiles: Array.from(files).filter(f => !f.webkitRelativePath || !f.webkitRelativePath.includes('/')).length
    });
    
    if (hasStructure) {
        console.log('🗂️ Processing as structured folder...');
        // Traditional structured folder workflow
        const skinFiles = organizeSkinFiles(files);
        
        if (!skinFiles) {
            console.log('❌ Invalid skin folder structure detected');
            updateUploadStatus('Invalid skin folder structure', 'error');
            return;
        }
        
        selectedSkinFiles = skinFiles;
        updateUploadStatus(`Ready to upload: ${skinFiles.name}`, 'success');
        uploadBtn.disabled = false;
    } else {
        console.log('🎨 Processing as loose PNG files...');
        // New loose PNG files workflow
        handleLoosePngFiles(files);
    }
}

function organizeSkinFiles(files) {
    // Expected structure: skin_name/category/sprite.png
    const fileArray = Array.from(files);
    
    // Group files by potential skin name (first directory level)
    const skinFolders = {};
    
    for (const file of fileArray) {
        if (!file.name.toLowerCase().endsWith('.png')) continue;
        
        const pathParts = file.webkitRelativePath.split('/');
        if (pathParts.length < 3) continue; // Need: skinName/category/file.png
        
        const skinName = pathParts[0];
        const category = pathParts[1];
        const fileName = pathParts[2];
        
        if (!skinFolders[skinName]) {
            skinFolders[skinName] = {};
        }
        
        if (!skinFolders[skinName][category]) {
            skinFolders[skinName][category] = [];
        }
        
        skinFolders[skinName][category].push({
            file: file,
            name: fileName
        });
    }
    
    // Find the most complete skin
    let bestSkin = null;
    let maxFiles = 0;
    
    for (const [skinName, categories] of Object.entries(skinFolders)) {
        const fileCount = Object.values(categories).reduce((sum, files) => sum + files.length, 0);
        if (fileCount > maxFiles) {
            maxFiles = fileCount;
            bestSkin = { name: skinName, categories: categories };
        }
    }
    
    if (!bestSkin || maxFiles < 10) { // At least 10 sprite files expected
        return null;
    }
    
    console.log('Selected skin:', bestSkin.name, 'with', maxFiles, 'files');
    return bestSkin;
}

// Auto-mapping logic for loose PNG files
function autoMapSprites(pngFiles) {
    const mapping = {};
    
    // Smart mapping patterns
    const namePatterns = {
        body: ['body', 'torso', 'main'],
        ear: ['ear', 'twitch'],
        face: ['face', 'head'],
        happy: ['happy', 'smile', 'joy', 'streak'],
        blink: ['blink', 'close', 'wink'],
        sleep: ['sleep', 'tired', 'drowsy'],
        left: ['left', 'l_'],
        right: ['right', 'r_'],
        paw: ['paw', 'hand', 'arm'],
        up: ['up', 'raise', 'above'],
        down: ['down', 'press', 'hit'],
        click: ['click', 'effect', 'spark'],
        table: ['table', 'desk', 'surface']
    };
    
    for (const png of pngFiles) {
        const nameLower = png.name.toLowerCase();
        
        // Try to match each required sprite
        for (const sprite of REQUIRED_SPRITES) {
            const slotKey = `${sprite.category}/${sprite.name}`;
            
            // Skip if already mapped
            if (mapping[slotKey]) continue;
            
            let matchScore = 0;
            
            // Direct name match (highest priority)
            if (sprite.name.toLowerCase().includes(nameLower) || nameLower.includes(sprite.name.toLowerCase())) {
                matchScore = 100;
            } else {
                // Pattern-based matching
                if (sprite.category === 'body') {
                    if (sprite.name === 'standardbody1' && namePatterns.body.some(p => nameLower.includes(p))) {
                        if (!namePatterns.ear.some(p => nameLower.includes(p))) {
                            matchScore = 80;
                        }
                    } else if (sprite.name === 'bodyeartwitch' && namePatterns.ear.some(p => nameLower.includes(p))) {
                        matchScore = 85;
                    }
                } else if (sprite.category === 'face') {
                    if (namePatterns.face.some(p => nameLower.includes(p))) {
                        if (sprite.name === 'happy_face' && namePatterns.happy.some(p => nameLower.includes(p))) {
                            matchScore = 85;
                        } else if (sprite.name === 'blink_face' && namePatterns.blink.some(p => nameLower.includes(p))) {
                            matchScore = 85;
                        } else if (sprite.name === 'sleepy_face' && namePatterns.sleep.some(p => nameLower.includes(p))) {
                            matchScore = 85;
                        } else if (sprite.name === 'stock_face' && !['happy', 'blink', 'sleep'].some(p => nameLower.includes(p))) {
                            matchScore = 70;
                        }
                    }
                } else if (sprite.category === 'paws') {
                    if (namePatterns.paw.some(p => nameLower.includes(p))) {
                        if (sprite.name === 'leftpawdown' && namePatterns.left.some(p => nameLower.includes(p)) && namePatterns.down.some(p => nameLower.includes(p))) {
                            matchScore = 90;
                        } else if (sprite.name === 'rightpawdown' && namePatterns.right.some(p => nameLower.includes(p)) && namePatterns.down.some(p => nameLower.includes(p))) {
                            matchScore = 90;
                        } else if (sprite.name === 'twopawsup' && namePatterns.up.some(p => nameLower.includes(p))) {
                            matchScore = 85;
                        }
                    }
                } else if (sprite.category === 'effects') {
                    if (namePatterns.click.some(p => nameLower.includes(p))) {
                        if (sprite.name === 'left_click_effect' && namePatterns.left.some(p => nameLower.includes(p))) {
                            matchScore = 90;
                        } else if (sprite.name === 'right_click_effect' && namePatterns.right.some(p => nameLower.includes(p))) {
                            matchScore = 90;
                        }
                    } else if (namePatterns.sleep.some(p => nameLower.includes(p))) {
                        if (sprite.name === 'sleepy1' && (nameLower.includes('1') || nameLower.includes('one'))) {
                            matchScore = 85;
                        } else if (sprite.name === 'sleepy2' && (nameLower.includes('2') || nameLower.includes('two'))) {
                            matchScore = 85;
                        } else if (sprite.name === 'sleepy3' && (nameLower.includes('3') || nameLower.includes('three'))) {
                            matchScore = 85;
                        }
                    }
                } else if (sprite.category === 'table') {
                    if (namePatterns.table.some(p => nameLower.includes(p))) {
                        matchScore = 80;
                    }
                }
            }
            
            // If we found a good match, record it
            if (matchScore >= 70) {
                if (!mapping[slotKey] || mapping[slotKey].score < matchScore) {
                    mapping[slotKey] = {
                        file: png,
                        score: matchScore
                    };
                }
            }
        }
    }
    
    return Object.fromEntries(
        Object.entries(mapping).map(([key, value]) => [key, value.file])
    );
}

// Handle loose PNG files (new workflow)
function handleLoosePngFiles(files) {
    console.log('🎨 Handling loose PNG files:', files.length);
    console.log('Files object:', files);
    
    try {
        // Filter for PNG files only
        availablePngFiles = Array.from(files).filter(file => 
            file.name.toLowerCase().endsWith('.png')
        );
        
        console.log('📄 Filtered PNG files:', availablePngFiles.length);
        
        if (availablePngFiles.length === 0) {
            updateUploadStatus('No PNG files found', 'error');
            return;
        }
        
        console.log('🗃️ Available PNG files:', availablePngFiles.map(f => f.name));
    } catch (error) {
        console.error('❌ Error filtering PNG files:', error);
        updateUploadStatus(`Error processing files: ${error.message}`, 'error');
        return;
    }
    
    console.log('📋 Found PNG files:', availablePngFiles.map(f => f.name));
    
    // Auto-map sprites
    console.log('🤖 Starting auto-mapping...');
    const autoMapping = autoMapSprites(availablePngFiles);
    console.log('🎯 Auto-mapping result:', autoMapping);
    console.log('📊 Mapped sprites:', Object.keys(autoMapping).length);
    
    // Initialize sprite mapping and show modal
    spriteMapping = autoMapping;
    console.log('💾 Sprite mapping initialized:', spriteMapping);
    
    console.log('🎭 About to show sprite mapping modal...');
    showSpriteMappingModal();
}

// Show sprite mapping modal
function showSpriteMappingModal() {
    console.log('🎭 Showing sprite mapping modal...');
    const modal = document.getElementById('spriteMappingModal');
    
    if (!modal) {
        console.error('❌ Sprite mapping modal not found in DOM!');
        updateUploadStatus('UI Error: Modal not found', 'error');
        return;
    }
    
    // Generate a default skin name
    const skinNameInput = document.getElementById('customSkinName');
    if (skinNameInput) {
        skinNameInput.value = `Custom Skin ${new Date().getTime().toString().slice(-4)}`;
        console.log('✅ Set default skin name');
    } else {
        console.error('❌ Skin name input not found!');
    }
    
    // Generate sprite mapping grid
    console.log('🔧 Generating sprite mapping UI...');
    generateSpriteMappingUI();
    
    // Show modal
    modal.style.display = 'flex';
    console.log('✅ Sprite mapping modal shown');
    
    // Clear upload status since we're now in mapping mode
    updateUploadStatus('', '');
}

// Generate the sprite mapping UI
function generateSpriteMappingUI() {
    const grid = document.getElementById('spriteMappingGrid');
    grid.innerHTML = '';
    
    REQUIRED_SPRITES.forEach((sprite, index) => {
        const slotKey = `${sprite.category}/${sprite.name}`;
        const mappedFile = spriteMapping[slotKey];
        const isAutoSuggested = mappedFile && Object.keys(autoMapSprites(availablePngFiles)).includes(slotKey);
        
        const slotDiv = document.createElement('div');
        slotDiv.className = `sprite-slot ${mappedFile ? 'mapped' : ''} ${isAutoSuggested ? 'auto-suggested' : ''}`;
        
        slotDiv.innerHTML = `
            <div class="sprite-info">
                <div class="sprite-name">${sprite.category}/${sprite.name}</div>
                <div class="sprite-description">${sprite.description}</div>
                <span class="sprite-category">${sprite.category}</span>
                ${isAutoSuggested ? '<span class="auto-suggestion-badge">Auto</span>' : ''}
            </div>
            <div class="sprite-file-selector">
                <select class="sprite-select" data-slot="${slotKey}">
                    <option value="">Select PNG file...</option>
                    ${availablePngFiles.map(file => 
                        `<option value="${file.name}" ${mappedFile && mappedFile.name === file.name ? 'selected' : ''}>${file.name}</option>`
                    ).join('')}
                </select>
            </div>
            <div class="sprite-preview ${mappedFile ? '' : 'empty'}">
                ${mappedFile ? `<img src="${URL.createObjectURL(mappedFile)}" alt="Preview">` : 'No file'}
            </div>
        `;
        
        grid.appendChild(slotDiv);
        
        // Add event listener for select change
        const select = slotDiv.querySelector('.sprite-select');
        select.addEventListener('change', (e) => {
            handleSpriteSelection(slotKey, e.target.value);
        });
    });
    
    updateMappingStats();
}

// Handle sprite selection change
function handleSpriteSelection(slotKey, fileName) {
    if (fileName) {
        const file = availablePngFiles.find(f => f.name === fileName);
        spriteMapping[slotKey] = file;
    } else {
        delete spriteMapping[slotKey];
    }
    
    // Update UI
    generateSpriteMappingUI();
}

// Update mapping statistics
function updateMappingStats() {
    const mappedCount = Object.keys(spriteMapping).length;
    document.getElementById('mappedCount').textContent = mappedCount;
    
    // Enable/disable confirm button
    const confirmBtn = document.getElementById('confirmMappingBtn');
    confirmBtn.disabled = mappedCount < 10; // Require at least 10 sprites
}

async function uploadSkinToESP32() {
    console.log('🎯 uploadSkinToESP32 called!');
    console.log('📊 selectedSkinFiles:', selectedSkinFiles);
    console.log('📊 isConnected:', isConnected);
    
    if (!selectedSkinFiles) {
        console.log('❌ No skin selected - selectedSkinFiles is:', selectedSkinFiles);
        updateUploadStatus('No skin selected', 'error');
        return;
    }
    
    if (!isConnected) {
        console.log('❌ ESP32 not connected - isConnected is:', isConnected);
        updateUploadStatus('Connect to ESP32 first', 'error');
        return;
    }
    
    try {
        console.log('🚀 Starting skin upload process...');
        console.log('📊 Selected skin files structure:', selectedSkinFiles);
        console.log('📊 Categories in selectedSkinFiles:', Object.keys(selectedSkinFiles.categories || {}));
        
        // Show progress
        uploadProgress.style.display = 'block';
        uploadBtn.disabled = true;
        clearUploadBtn.disabled = true;
        
        updateProgress(0, 'Converting PNG files to binary...');
        
        // Convert PNG files to binary format
        console.log('🔄 Starting PNG to binary conversion...');
        const binaryFiles = await convertSkinToBinary(selectedSkinFiles);
        console.log('✅ Conversion complete, binary files:', binaryFiles);
        
        // Validate that all 15 required sprites are present before uploading
        const missingSprites = getMissingRequiredSprites(binaryFiles);
        if (missingSprites.length > 0) {
            const missingList = missingSprites.join(', ');
            console.warn('❌ Missing required sprites:', missingList);
            updateUploadStatus(`Missing required sprites: ${missingList}`, 'error');
            uploadProgress.style.display = 'none';
            throw new Error(`Missing required sprites: ${missingList}`);
        }
        
        updateProgress(30, 'Uploading to ESP32...');
        
        // Upload files via serial
        console.log('📤 Starting upload to ESP32...');
        await uploadBinaryFiles(binaryFiles);
        
        updateProgress(100, 'Upload complete!');
        
        // Add to skin selector
        const option = document.createElement('option');
        option.value = selectedSkinFiles.name;
        option.textContent = selectedSkinFiles.name;
        skinSelect.appendChild(option);
        // Preselect newly uploaded skin for convenience
        skinSelect.value = selectedSkinFiles.name;
        
        updateUploadStatus(`Successfully uploaded: ${selectedSkinFiles.name}`, 'success');
        
        setTimeout(() => {
            uploadProgress.style.display = 'none';
            clearSelectedSkin();
        }, 2000);
        
    } catch (error) {
        console.error('Upload failed:', error);
        updateUploadStatus('Upload failed: ' + error.message, 'error');
        uploadProgress.style.display = 'none';
    } finally {
        uploadBtn.disabled = false;
        clearUploadBtn.disabled = false;
    }
}

async function convertSkinToBinary(skinFiles) {
    console.log('🔄 Converting PNG files to binary format...');
    console.log('Skin files structure:', skinFiles);
    
    const binaryFiles = [];
    let processedCount = 0;
    
    // Handle both structured and mapped skin formats
    if (!skinFiles.categories || Object.keys(skinFiles.categories).length === 0) {
        console.error('❌ No categories found in skin files:', skinFiles);
        throw new Error('No valid sprite files found to convert');
    }
    
    const totalFiles = Object.values(skinFiles.categories).reduce((sum, files) => sum + files.length, 0);
    console.log(`📊 Total files to convert: ${totalFiles}`);
    
    // Process each category
    for (const [category, files] of Object.entries(skinFiles.categories)) {
        console.log(`📁 Processing category: ${category} (${files.length} files)`);
        
        for (const fileInfo of files) {
            try {
                console.log(`🔄 Converting: ${fileInfo.name} from category: ${category}`);
                console.log(`📄 File info:`, fileInfo);
                console.log(`📄 File object:`, fileInfo.file);
                console.log(`📄 File size:`, fileInfo.file.size);
                console.log(`📄 File type:`, fileInfo.file.type);
                
                updateProgress(30 + (processedCount / totalFiles) * 40, `Converting ${fileInfo.name}...`);
                
                const binaryData = await convertPngToBinary(fileInfo.file);
                const binaryFile = {
                    category: category,
                    filename: fileInfo.name.replace('.png', '.bin'),
                    data: binaryData
                };
                
                binaryFiles.push(binaryFile);
                processedCount++;
                
                console.log(`✅ Converted: ${fileInfo.name} → ${binaryFile.filename} (${binaryData.byteLength} bytes)`);
            } catch (error) {
                console.error(`❌ Failed to convert ${fileInfo.name}:`, error);
                console.error(`❌ Error details:`, error.stack);
                console.error(`❌ File info that failed:`, fileInfo);
                // Continue with other files but report the error
                updateProgress(30 + (processedCount / totalFiles) * 40, `⚠️ Failed: ${fileInfo.name}`);
            }
        }
    }
    
    console.log(`📊 Conversion complete: ${binaryFiles.length}/${totalFiles} files converted`);
    
    if (binaryFiles.length === 0) {
        throw new Error('No files were successfully converted to binary format');
    }
    
    return { name: skinFiles.name, files: binaryFiles };
}

async function convertPngToBinary(file) {
    console.log('🔄 convertPngToBinary called with file:', file);
    console.log('📄 File details - name:', file.name, 'size:', file.size, 'type:', file.type);
    
    return new Promise((resolve, reject) => {
        const img = new Image();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        const cleanup = () => {
            if (img.src) {
                URL.revokeObjectURL(img.src);
            }
        };
        
        img.onerror = (error) => {
            console.error('❌ Image load error:', error);
            cleanup();
            reject(new Error(`Failed to load image: ${file.name}`));
        };
        
        img.onload = () => {
            try {
                console.log('✅ Image loaded successfully:', file.name);
                // Set canvas to 64x64
                canvas.width = 64;
                canvas.height = 64;
                
                // Draw and resize image
                ctx.imageSmoothingEnabled = false; // Pixel art style
                ctx.drawImage(img, 0, 0, 64, 64);
                
                // Get image data
                const imageData = ctx.getImageData(0, 0, 64, 64);
                const pixels = imageData.data;
                
                // Create BCAT header (16 bytes total) - MUST match C struct exactly!
                // C struct: magic[4], width[2], height[2], format[2], data_size[4], reserved[2]
                const header = new ArrayBuffer(16);
                const headerView = new DataView(header);
                
                // Magic number "BCAT" (4 bytes)
                headerView.setUint8(0, 0x42); // 'B'
                headerView.setUint8(1, 0x43); // 'C' 
                headerView.setUint8(2, 0x41); // 'A'
                headerView.setUint8(3, 0x54); // 'T'
                
                // Width (2 bytes, little endian)
                headerView.setUint16(4, 64, true);
                
                // Height (2 bytes, little endian)
                headerView.setUint16(6, 64, true);
                
                // Format (2 bytes, little endian) - LV_IMG_CF_RGB565A8 = 5
                headerView.setUint16(8, 5, true);
                
                // Data size (4 bytes, little endian) - FIXED: moved before reserved
                headerView.setUint32(10, 12288, true);
                
                // Reserved (2 bytes, little endian) - FIXED: moved to end
                headerView.setUint16(14, 0, true);
                
                // Convert pixels to RGB565 + Alpha (3 bytes per pixel)
                const pixelData = new ArrayBuffer(12288);
                const pixelView = new DataView(pixelData);
                
                for (let i = 0; i < 64 * 64; i++) {
                    const pixelIndex = i * 4; // RGBA source
                    const r = pixels[pixelIndex];
                    const g = pixels[pixelIndex + 1];
                    const b = pixels[pixelIndex + 2];
                    const a = pixels[pixelIndex + 3];
                    
                    // Convert RGB888 to RGB565
                    const r5 = (r >> 3) & 0x1F;
                    const g6 = (g >> 2) & 0x3F;
                    const b5 = (b >> 3) & 0x1F;
                    const rgb565 = (r5 << 11) | (g6 << 5) | b5;
                    
                    // Calculate correct offset (3 bytes per pixel: RGB565 + Alpha)
                    const pixelOffset = i * 3;
                    
                    // Write RGB565 (2 bytes, little endian)
                    pixelView.setUint16(pixelOffset, rgb565, true);
                    
                    // Write Alpha (1 byte)
                    pixelView.setUint8(pixelOffset + 2, a);
                }
                
                // Combine header and pixel data
                const result = new ArrayBuffer(16 + 12288);
                const resultView = new Uint8Array(result);
                resultView.set(new Uint8Array(header), 0);
                resultView.set(new Uint8Array(pixelData), 16);
                
                cleanup();
                resolve(result);
                
            } catch (error) {
                cleanup();
                reject(error);
            }
        };
        
        // Load the image file (error handler already set above)
        console.log('🔗 Creating object URL for file:', file.name);
        img.src = URL.createObjectURL(file);
        console.log('🔗 Image src set to:', img.src);
    });
}

async function uploadBinaryFiles(binaryFiles) {
    console.log('🚀 Starting file upload to ESP32...');
    
    if (!isConnected) {
        throw new Error('ESP32 not connected');
    }
    
    const totalFiles = binaryFiles.files.length;
    let uploadedCount = 0;
    
    // Create skin directory structure
    updateProgress(75, 'Creating directories...');
    await sendCommandWithResponse(`FILE_CREATE_DIR:/skins/${binaryFiles.name}`);
    
    // Upload each file
    const failedFiles = [];
    for (const file of binaryFiles.files) {
        const progress = 70 + (uploadedCount / totalFiles) * 25;
        updateProgress(progress, `Uploading ${file.filename}...`);
        
        try {
            await uploadSingleFile(file, binaryFiles.name);
            uploadedCount++;
            console.log(`✅ Uploaded: ${file.filename}`);
        } catch (error) {
            console.error(`❌ Failed to upload ${file.filename}:`, error);
            failedFiles.push({ filename: file.filename, error: error.message });
            
            // Continue with other files unless it's a fatal error
            if (error.message.includes('ESP32 not connected') || error.message.includes('timeout')) {
                throw error; // Fatal errors should stop upload
            }
        }
    }
    
    // Report summary
    if (failedFiles.length > 0) {
        console.warn(`⚠️ Upload completed with ${failedFiles.length} failed files:`, failedFiles);
        updateProgress(95, `Upload completed: ${uploadedCount}/${totalFiles} files successful`);
    }
    
    // Create manifest file
    const manifest = {
        name: binaryFiles.name,
        version: "1.0",
        files: binaryFiles.files.map(f => ({
            category: f.category,
            filename: f.filename,
            size: f.data.byteLength
        })),
        created: new Date().toISOString()
    };
    
    await uploadManifest(binaryFiles.name, manifest);
    
    console.log(`🎉 Successfully uploaded skin: ${binaryFiles.name}`);
}

async function uploadSingleFile(file, skinName) {
    const filePath = buildESPPath('skins', skinName, file.category, file.filename);
    const fileSize = file.data.byteLength;
    const chunkSize = 512; // Safe chunk size for serial
    
    // Start file upload
    try {
        const startResponse = await sendCommandWithResponse(`FILE_UPLOAD_START:${filePath}:${fileSize}`);
        if (!startResponse.includes('FILE_READY')) {
            throw new Error(`Failed to start upload: ${startResponse}`);
        }
    } catch (error) {
        // Attempt recovery if ESP32 reports an in-progress upload
        if (error.message.includes('FILE_START_FAILED')) {
            try {
                // Abort any stuck upload on the device and retry once
                await sendCommandWithResponse('FILE_UPLOAD_ABORT');
                await delay(200);
                const retryResponse = await sendCommandWithResponse(`FILE_UPLOAD_START:${filePath}:${fileSize}`);
                if (!retryResponse.includes('FILE_READY')) {
                    throw new Error(`Failed to start upload (after abort): ${retryResponse}`);
                }
            } catch (abortErr) {
                throw new Error(`Cannot create file on ESP32: ${filePath} - Check ESP32 storage space and file permissions`);
            }
        } else {
            throw error;
        }
    }
    
    // Send file data in chunks
    const dataArray = new Uint8Array(file.data);
    for (let offset = 0; offset < fileSize; offset += chunkSize) {
        const chunk = dataArray.slice(offset, Math.min(offset + chunkSize, fileSize));
        const base64Chunk = arrayBufferToBase64(chunk.buffer);
        
        const response = await sendCommandWithResponse(`FILE_DATA:${base64Chunk}`);
        if (!response.includes('FILE_ACK')) {
            throw new Error(`Upload failed at offset ${offset}`);
        }
        
        // Small delay to prevent overwhelming the serial buffer
        await delay(10);
    }
    
    // End file upload
    try {
        const endResponse = await sendCommandWithResponse(`FILE_UPLOAD_END:${filePath}`);
        if (!endResponse.includes('FILE_COMPLETE') && !endResponse.includes('Upload complete') && !endResponse.includes('📦 Upload complete')) {
            throw new Error(`Failed to complete upload: ${endResponse}`);
        }
    } catch (error) {
        // Check if this is a file corruption error (recoverable)
        if (error.message.includes('FILE_END_FAILED')) {
            console.warn(`⚠️ File upload corrupted, ESP32 cleaned up: ${file.filename}`);
            throw new Error(`File corrupted during upload: ${file.filename} - retry upload`);
        }
        throw error; // Re-throw other errors
    }
}

async function uploadManifest(skinName, manifest) {
    const manifestJson = JSON.stringify(manifest, null, 2);
    const manifestData = new TextEncoder().encode(manifestJson);
    const filePath = `/skins/${skinName}/manifest.json`;
    
    // Upload manifest as a regular file
    await uploadSingleFile({
        category: '',
        filename: 'manifest.json',
        data: manifestData.buffer
    }, skinName);
}

// Build a normalized ESP32 path from segments, collapsing duplicate slashes
function buildESPPath(...segments) {
    return '/' + segments.filter(Boolean).join('/').replace(/\/+/g, '/');
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const base64chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let result = "";
    
    // Process bytes in groups of 3
    for (let i = 0; i < bytes.length; i += 3) {
        const byte1 = bytes[i];
        const byte2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const byte3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        
        // Combine 3 bytes into 24-bit number
        const bitmap = (byte1 << 16) | (byte2 << 8) | byte3;
        
        // Extract 4 6-bit values and convert to base64 characters
        result += base64chars.charAt((bitmap >> 18) & 63);
        result += base64chars.charAt((bitmap >> 12) & 63);
        result += base64chars.charAt((bitmap >> 6) & 63);
        result += base64chars.charAt(bitmap & 63);
    }
    
    // Add proper padding
    const padding = bytes.length % 3;
    if (padding === 1) {
        result = result.slice(0, -2) + "==";
    } else if (padding === 2) {
        result = result.slice(0, -1) + "=";
    }
    
    return result;
}

async function sendCommandWithResponse(command, timeoutMs = 5000) {
    try {
        console.log('📤 Sending command:', command);
        
        // Send the command
        await window.electronAPI.sendSerialCommand(command);
        
        // Wait for the actual ESP32 response
        const response = await waitForESP32Response(command, timeoutMs);
        console.log('📥 Received response:', response);
        
        return response;
    } catch (error) {
        console.error('❌ Command failed:', command, error);
        throw new Error(`Command failed: ${error.message}`);
    }
}

// Wait for specific ESP32 response patterns
async function waitForESP32Response(command, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            window.electronAPI.removeAllListeners('serial-data');
            reject(new Error(`Timeout waiting for response to: ${command}`));
        }, timeoutMs);
        
        // Expected success and error patterns based on command type (strict)
        const isStart = command.startsWith('FILE_UPLOAD_START:');
        const isData = command.startsWith('FILE_DATA:');
        const isEnd = command.startsWith('FILE_UPLOAD_END:');
        const isCreate = command.startsWith('FILE_CREATE_DIR:');
        const isAbort = command === 'FILE_UPLOAD_ABORT';
        
        let expectedResponses = [];
        let errorResponses = [];
        if (isStart) {
            expectedResponses = ['FILE_READY'];
            errorResponses = ['FILE_START_FAILED'];
        } else if (isData) {
            expectedResponses = ['FILE_ACK'];
            errorResponses = ['FILE_DATA_FAILED'];
        } else if (isEnd) {
            // Only accept explicit completion, not the informational "Upload complete" line
            expectedResponses = ['FILE_COMPLETE'];
            errorResponses = ['FILE_END_FAILED'];
        } else if (isCreate) {
            expectedResponses = ['DIR_CREATED', '✅ DIR_CREATED'];
            errorResponses = ['DIR_CREATE_FAILED'];
        } else if (isAbort) {
            expectedResponses = ['FILE_ABORTED', 'FILE_NO_ACTIVE_UPLOAD'];
            errorResponses = [];
        } else {
            expectedResponses = ['OK', 'ACK', 'COMPLETE'];
            errorResponses = ['FAILED', 'ERROR'];
        }
        
        const onSerialData = (event, data) => {
            console.log('📡 ESP32 data received:', data);
            
            // Strict error handling: only treat command-specific errors as failures
            for (const err of errorResponses) {
                if (data.includes(err)) {
                    clearTimeout(timeoutId);
                    window.electronAPI.removeAllListeners('serial-data');
                    reject(new Error(`ESP32 error: ${data}`));
                    return;
                }
            }
            
            // Check if this is the response we're waiting for
            for (const expected of expectedResponses) {
                if (data.includes(expected)) {
                    clearTimeout(timeoutId);
                    window.electronAPI.removeAllListeners('serial-data');
                    resolve(data);
                    return;
                }
            }
        };
        
        // Listen for serial data
        window.electronAPI.onSerialData(onSerialData);
    });
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// =============================
// Helpers for skin management
// =============================

async function listSkinsFromDevice(timeoutMs = 1500) {
    const skins = new Set();
    
    // Send list command
    await window.electronAPI.sendSerialCommand('SKIN_LIST');
    
    // Collect lines for a short window or until a Total line appears
    return new Promise((resolve) => {
        let inactivityTimer = null;
        const resetTimer = () => {
            if (inactivityTimer) clearTimeout(inactivityTimer);
            inactivityTimer = setTimeout(() => {
                window.electronAPI.removeAllListeners('serial-data');
                resolve(Array.from(skins));
            }, timeoutMs);
        };
        
        const onSerialData = (event, data) => {
            const line = (data || '').toString();
            
            // Example lines:
            // "🎨 Available skins:"
            // "   - /skins/skin_1" or "   - skin_1"
            // "   Total: 1 skins available"
            if (line.includes('-')) {
                const afterDash = line.split('-').pop().trim();
                if (afterDash) {
                    const name = afterDash.split('/').pop();
                    if (name && name !== 'skins' && name !== 'stock') {
                        skins.add(name);
                    }
                }
            }
            if (line.toLowerCase().includes('total:')) {
                // Done
                window.electronAPI.removeAllListeners('serial-data');
                resolve(Array.from(skins));
                return;
            }
            resetTimer();
        };
        
        window.electronAPI.onSerialData(onSerialData);
        resetTimer();
    });
}

async function waitForSkinLoadResult(skinName, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
        const expectedOk = skinName === 'stock' ? '✅ SKIN_LOADED:stock' : `✅ SKIN_LOADED:${skinName}`;
        const expectedFail = skinName === 'stock' ? '❌ SKIN_LOAD_FAILED:stock' : `❌ SKIN_LOAD_FAILED:${skinName}`;
        
        const timeoutId = setTimeout(() => {
            window.electronAPI.removeAllListeners('serial-data');
            reject(new Error(`Timeout waiting for skin load: ${skinName}`));
        }, timeoutMs);
        
        const onSerialData = (event, data) => {
            const line = (data || '').toString();
            if (line.includes(expectedOk)) {
                clearTimeout(timeoutId);
                window.electronAPI.removeAllListeners('serial-data');
                resolve();
                return;
            }
            if (line.includes(expectedFail)) {
                clearTimeout(timeoutId);
                window.electronAPI.removeAllListeners('serial-data');
                reject(new Error(`ESP32 reported failure loading skin: ${skinName}`));
                return;
            }
        };
        
        window.electronAPI.onSerialData(onSerialData);
    });
}

function getMissingRequiredSprites(binaryFiles) {
    const present = new Set(
        (binaryFiles.files || []).map(f => `${f.category}/${f.filename}`)
    );
    const missing = [];
    REQUIRED_SPRITES.forEach(sprite => {
        const key = `${sprite.category}/${sprite.name}.bin`;
        if (!present.has(key)) {
            missing.push(`${sprite.category}/${sprite.name}`);
        }
    });
    return missing;
}

function clearSelectedSkin() {
    selectedSkinFiles = null;
    uploadBtn.disabled = true;
    uploadProgress.style.display = 'none';
    updateUploadStatus('Select a skin folder to upload', 'info');
}

function updateProgress(percent, message) {
    progressFill.style.width = percent + '%';
    progressText.textContent = message;
}

function updateUploadStatus(message, type = 'info') {
    const uploadText = uploadArea.querySelector('.upload-text strong');
    const originalText = 'Drop skin folder here';
    
    if (type === 'success') {
        uploadText.textContent = '✅ ' + message;
        uploadText.style.color = '#22c55e';
    } else if (type === 'error') {
        uploadText.textContent = '❌ ' + message;
        uploadText.style.color = '#ef4444';
    } else {
        uploadText.textContent = originalText;
        uploadText.style.color = '';
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
    
    // Test JSZip availability on startup
    setTimeout(() => {
        if (typeof JSZip !== 'undefined') {
            console.log('✅ JSZip loaded successfully on startup');
        } else {
            console.error('❌ JSZip failed to load on startup - ZIP uploads will not work');
        }
    }, 2000);
});