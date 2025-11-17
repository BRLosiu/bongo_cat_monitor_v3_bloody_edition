/**
 * Bongo Cat Electron App - Stock-only Skin Mode
 * Upload functionality removed; retains stock reset and status display
 */

// Global state
let selectedTransferFile = null;
let uploadInProgress = false;
let uploadCancelled = false;

const DEFAULT_BRIGHTNESS = 100;
const DEFAULT_AUTO_DIM_TIMEOUT = 5;
const MAX_AUTO_DIM_TIMEOUT = 240;

const DEFAULT_ALLOWED_SKINS = ['stock', 'demon'];
let skinAccessState = {
    tier: 1,
    allowedSkins: [...DEFAULT_ALLOWED_SKINS],
    maxTier: 3
};
let skinTierInputRowDefaultDisplay = '';

let latestEnhancedStats = null;
let lastTimeSyncMinute = null;

const GIGACAT_TICKER_DATA = [
    { name: 'locutus28' },
    { name: 'Biergamoasta' },
    { name: 'Guardian2106' },
    { name: 'serenityslr' },
    { name: 'Phenixcorp' },
    { name: 'user_1845401279' },
    { name: 'user_3011771657' },
    { name: 'NEXA by 今奇玩具' },
    { name: 'Yuhugaho' },
    { name: 'ZarBrand' },
    { name: 'user_1739163335' }
];

const CHONKY_TICKER_DATA = [
    { name: 'Shelltech' },
    { name: 'slimelabz3d' },
    { name: 'user_3035127398' },
    { name: 'Coral' },
    { name: 'DanTheScienceMan' },
    { name: 'Bjefo' },
    { name: 'DarkMal0_' },
    { name: 'spagenstecher' },
    { name: 'Sang Cho' },
    { name: 'jacobezzo23' },
    { name: 'Mason The Barney' },
    { name: 'Dreniam' },
    { name: 'ToucanF16' },
    { name: 'Meowcin' },
    { name: 'user_3056787802' },
    { name: 'Salavore' },
    { name: 'Oldskoolrave' },
    { name: 'Christian' },
    { name: 'Metro_Gnomin' },
    { name: 'user_3704442784' },
    { name: 'user_3212702507' }
];

const SMALL_CAT_TICKER_DATA = [
    { name: 'jlbanks1s' },
    { name: 'SonOfWisdom' },
    { name: 'ninefox' },
    { name: 'olorle' },
    { name: 'thnmlssfpv' },
    { name: 'user_1765692645' },
    { name: 'Timmääää' },
    { name: 'LordMeeple' },
    { name: 'user_2274186745' },
    { name: 'Vinz' },
    { name: 'Osprey Designs' },
    { name: 'Mikam' },
    { name: 'stark-50' },
    { name: 'user_1904647318' },
    { name: 'simeon.chatz' },
    { name: 'OzMxMfg' },
    { name: 'zdziczew' },
    { name: 'aldt' },
    { name: 'Euronext' },
    { name: 'dmworking247' },
    { name: 'JAMAR68' },
    { name: 'paddymelt' },
    { name: 'user_3792260789' },
    { name: 'Charles' },
    { name: 'AlphaCentauri' },
    { name: 'cool pidgey' },
    { name: 'AJ' },
    { name: 'Pushkar' },
    { name: 'Ziegelus' },
    { name: 'nolemo' },
    { name: 'Tumbi' },
    { name: 'Tata.z.Córką' },
    { name: 'W. Hoff' },
    { name: 'digitaloverdose' },
    { name: 'LINUStheRAT' },
    { name: 'Dee3D' },
    { name: 'Karsena' },
    { name: 'Lab_Grunt_01' },
    { name: 'user_2367493015' },
    { name: 'RawringMouse' },
    { name: 'cosmith' },
    { name: 'plc_one' },
    { name: 'Andale' },
    { name: 'kaewoei' },
    { name: 'DeanLearner' },
    { name: 'About63Cats' },
    { name: 'user_2437483274' },
    { name: 'BloodyRaven' },
    { name: 'user_2262450438' },
    { name: 'user_1450361989' },
    { name: 'Wusel' },
    { name: 'MI&ME' },
    { name: 'user_3773403421' },
    { name: 'KoreaRiceBox' },
    { name: 'notasol' },
    { name: 'user_2039955562' },
    { name: 'Clay' },
    { name: 'seniorgato' },
    { name: 'user_11305418' },
    { name: 'user_1860429512' },
    { name: 'Loutrinette' },
    { name: 'みたらい' },
    { name: 'dankleberg' },
    { name: 'Elmlea' },
    { name: 'user_3370396127' },
    { name: 'hankzetank' },
    { name: 'johnny_beebs' },
    { name: 'Droogs' },
    { name: 'thedeancorp' },
    { name: 'ER1001' },
    { name: 'Gonker' },
    { name: 'BlueBerryPi' },
    { name: 'Tinchox' },
    { name: 'PK' },
    { name: 'CocoJamoon' },
    { name: 'clemens' },
    { name: 'syntaxt3rr0r' },
    { name: 'RobbyG' },
    { name: 'Beanman2682' },
    { name: 'Wuflsy 2 go' },
    { name: 'mst3ch' },
    { name: 'iTower' },
    { name: 'user_806091799' },
    { name: 'milosh' },
    { name: 'slug monkey' },
    { name: 'jademail000' },
    { name: 'FabimachtSachen' },
    { name: 'mandelmichaeld' }
];

const SUPPORTER_TICKER_SETTINGS = {
    duplicateSegments: 2,
    baseDurationSeconds: 26,
    perSupporterSeconds: 2.25
};

const reduceMotionMediaQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

const SUPPORTER_TIER_CONFIG = {
    gigacat: {
        label: 'Gigacat Supporters',
        theme: 'gigacat',
        data: GIGACAT_TICKER_DATA
    },
    chonky: {
        label: 'Chonky Cat Supporters',
        theme: 'chonky',
        data: CHONKY_TICKER_DATA
    },
    small: {
        label: 'Small Cat Supporters',
        theme: 'small',
        data: SMALL_CAT_TICKER_DATA
    }
};

let activeSupporterTierTrigger = null;
let overlayKeyListenerActive = false;
const platformInfo = {
    isMac: false
};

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

    // Keyboard permissions
    keyboardPermissionBanner: null,
    keyboardPermissionMessage: null,
    keyboardPermissionRetry: null,
    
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
    
    // Settings modal
    settingsBtn: null,
    settingsModal: null,
    closeSettings: null,
    applySettings: null,
    saveSettings: null,
    resetSettings: null,
    
    // Stats elements
    wpmValue: null,
    timeValue: null,
    enhancedStatsValue: null,
    statsLimitationsNote: null,
    
    // LHM Status
    lhmStatus: null,
    lhmStatusIcon: null,
    lhmStatusText: null,

    // Appearance controls
    appearanceSkin: null,
    appearanceElement: null,
    rememberAppearance: null,
    applyAppearanceBtn: null,
    clearAppearanceBtn: null,
    skinTierPassword: null,
    unlockSkinBtn: null,
    skinTierStatus: null,
    skinTierInputRow: null,
    skinTierLabel: null,
    showUnlockBtn: null,

    // Supporter ticker
    supporterTicker: null,
    supporterTrack: null,
    chonkyTicker: null,
    chonkyTrack: null,
    smallTicker: null,
    smallTrack: null,
    supporterTierTriggers: [],
    supporterOverlay: null,
    supporterOverlayPanel: null,
    supporterOverlayTitle: null,
    supporterOverlayCount: null,
    supporterOverlayList: null,
    supporterOverlayClose: null,
    supporterOverlayBackdrop: null
};

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', async () => {
    initializeElements();
    await detectPlatform();
    setupEventListeners();
    initializeConnection();
    refreshAvailablePorts();
    refreshUploadedSkins();
    updateCurrentSkinDisplay();
    startStatsUpdates();
    setupRealtimeStatsEventListeners();
    updateEnhancedStatsDisplay();
    await setupKeyboardPermissionHandlers();
    await loadDisplayPreferences();
    await refreshSkinAccess();
    await loadAppearanceToUI();
    initializeTicker({
        data: GIGACAT_TICKER_DATA,
        tickerElement: elements.supporterTicker,
        trackElement: elements.supporterTrack,
        settings: SUPPORTER_TICKER_SETTINGS
    });
    initializeTicker({
        data: CHONKY_TICKER_DATA,
        tickerElement: elements.chonkyTicker,
        trackElement: elements.chonkyTrack,
        settings: SUPPORTER_TICKER_SETTINGS
    });
    initializeTicker({
        data: SMALL_CAT_TICKER_DATA,
        tickerElement: elements.smallTicker,
        trackElement: elements.smallTrack,
        settings: SUPPORTER_TICKER_SETTINGS
    });
    setupSupporterTierInteractions();
});

/**
 * Initialize DOM element references
 */
function initializeElements() {
    // Upload-related elements removed in stock-only mode
    
    // Keyboard permissions
    elements.keyboardPermissionBanner = document.getElementById('keyboardPermissionBanner');
    elements.keyboardPermissionMessage = document.getElementById('keyboardPermissionMessage');
    elements.keyboardPermissionRetry = document.getElementById('keyboardPermissionRetry');

    // Connection
    elements.connectionStatus = document.getElementById('connectionStatus');
    elements.portSelect = document.getElementById('portSelect');
    elements.connectBtn = document.getElementById('connectBtn');
    elements.refreshBtn = document.getElementById('refreshBtn');
    
    // Current skin display
    elements.currentSkinName = document.getElementById('currentSkinName');
    
    // Settings modal
    elements.settingsBtn = document.getElementById('settingsBtn');
    elements.settingsModal = document.getElementById('settingsModal');
    elements.closeSettings = document.getElementById('closeSettings');
    elements.applySettings = document.getElementById('applySettings');
    elements.saveSettings = document.getElementById('saveSettings');
    elements.resetSettings = document.getElementById('resetSettings');
    
    // Stats elements
    elements.wpmValue = document.getElementById('wpmValue');
    elements.timeValue = document.getElementById('timeValue');
    elements.enhancedStatsValue = document.getElementById('enhancedStatsValue');
    elements.statsLimitationsNote = document.getElementById('statsLimitationsNote');
    
    // LHM Status elements
    elements.lhmStatus = document.getElementById('lhmStatus');
    elements.lhmStatusIcon = document.getElementById('lhmStatusIcon');
    elements.lhmStatusText = document.getElementById('lhmStatusText');
    
    // Appearance controls
    elements.appearanceSkin = document.getElementById('appearanceSkin');
    elements.appearanceElement = document.getElementById('appearanceElement');
    elements.rememberAppearance = document.getElementById('rememberAppearance');
    elements.applyAppearanceBtn = document.getElementById('applyAppearanceBtn');
    elements.clearAppearanceBtn = document.getElementById('clearAppearanceBtn');
    elements.skinTierPassword = document.getElementById('skinTierPassword');
    elements.unlockSkinBtn = document.getElementById('unlockSkinBtn');
    elements.skinTierStatus = document.getElementById('skinTierStatus');
    elements.skinTierLabel = document.getElementById('skinTierLabel');
    elements.skinTierInputRow = document.getElementById('skinTierInputRow');
    elements.showUnlockBtn = document.getElementById('showUnlockBtn');
    if (elements.skinTierInputRow && !skinTierInputRowDefaultDisplay) {
        skinTierInputRowDefaultDisplay = window.getComputedStyle(elements.skinTierInputRow).display || '';
    }

    // New skin manager elements
    elements.activeSkinPreview = document.getElementById('activeSkinPreview');
    elements.fileSelectionStatus = document.getElementById('fileSelectionStatus');

    // Supporter ticker elements
    elements.supporterTicker = document.getElementById('supporterTicker');
    elements.supporterTrack = document.getElementById('supporterTrack');
    elements.chonkyTicker = document.getElementById('chonkyTicker');
    elements.chonkyTrack = document.getElementById('chonkyTrack');
    elements.smallTicker = document.getElementById('smallTicker');
    elements.smallTrack = document.getElementById('smallTrack');
    elements.supporterTierTriggers = Array.from(document.querySelectorAll('.supporter-tier-trigger[data-tier]'));
    elements.supporterOverlay = document.getElementById('supporterOverlay');
    elements.supporterOverlayPanel = document.getElementById('supporterOverlayPanel');
    elements.supporterOverlayTitle = document.getElementById('supporterOverlayTitle');
    elements.supporterOverlayCount = document.getElementById('supporterOverlayCount');
    elements.supporterOverlayList = document.getElementById('supporterOverlayList');
    elements.supporterOverlayClose = document.getElementById('supporterOverlayClose');
    elements.supporterOverlayBackdrop = document.getElementById('supporterOverlayBackdrop');
}

function initializeTicker({ data, tickerElement, trackElement, settings }) {
    if (!tickerElement || !trackElement) {
        return;
    }

    if (!Array.isArray(data) || data.length === 0) {
        tickerElement.style.display = 'none';
        return;
    }

    tickerElement.style.display = '';
    trackElement.innerHTML = '';
    trackElement.setAttribute('role', 'list');

    const baseSegment = buildSupporterSegment(data);
    trackElement.appendChild(baseSegment);

    const duplicateCount = Math.max(2, settings?.duplicateSegments ?? 2);
    for (let i = 1; i < duplicateCount; i += 1) {
        trackElement.appendChild(baseSegment.cloneNode(true));
    }

    const durationSeconds = computeTickerDuration(data, settings);
    trackElement.style.setProperty('--ticker-duration', `${durationSeconds}s`);

    applyReducedMotionPreference(trackElement);
}

function setupSupporterTierInteractions() {
    if (!Array.isArray(elements.supporterTierTriggers) || elements.supporterTierTriggers.length === 0) {
        return;
    }

    elements.supporterTierTriggers.forEach((trigger) => {
        const tierKey = trigger?.dataset?.tier;
        if (!tierKey || !SUPPORTER_TIER_CONFIG[tierKey]) {
            return;
        }

        trigger.addEventListener('click', () => openSupporterOverlay(tierKey, trigger));
        trigger.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openSupporterOverlay(tierKey, trigger);
            }
        });
    });
}

function openSupporterOverlay(tierKey, triggerElement) {
    const config = SUPPORTER_TIER_CONFIG[tierKey];
    if (!config || !elements.supporterOverlay || !elements.supporterOverlayPanel) {
        return;
    }

    activeSupporterTierTrigger = triggerElement || null;

    elements.supporterOverlay.dataset.theme = config.theme || 'gigacat';
    elements.supporterOverlay.setAttribute('data-state', 'visible');
    elements.supporterOverlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('supporter-overlay-open');

    if (elements.supporterOverlayTitle) {
        elements.supporterOverlayTitle.textContent = config.label;
    }

    if (elements.supporterOverlayCount) {
        const count = Array.isArray(config.data) ? config.data.length : 0;
        elements.supporterOverlayCount.textContent = `${count} supporter${count === 1 ? '' : 's'}`;
    }

    populateSupporterOverlayList(config);

    elements.supporterOverlayList?.scrollTo({ top: 0 });
    elements.supporterOverlayClose?.focus({ preventScroll: true });

    if (!overlayKeyListenerActive) {
        document.addEventListener('keydown', handleOverlayGlobalKeydown);
        overlayKeyListenerActive = true;
    }
}

function populateSupporterOverlayList(config) {
    if (!elements.supporterOverlayList) return;

    const wrapper = elements.supporterOverlayList;
    wrapper.innerHTML = '';
    wrapper.setAttribute('aria-label', config.label);

    const supporters = Array.isArray(config.data) ? config.data : [];
    supporters.forEach((entry, index) => {
        const name = getSupporterName(entry);
        if (!name) return;

        const item = document.createElement('div');
        item.className = 'supporter-overlay__item';
        item.setAttribute('role', 'listitem');

        const indexSpan = document.createElement('span');
        indexSpan.className = 'supporter-overlay__item-index';
        indexSpan.textContent = `${index + 1}.`;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'supporter-overlay__item-name';
        nameSpan.textContent = name;

        item.appendChild(indexSpan);
        item.appendChild(nameSpan);
        wrapper.appendChild(item);
    });
}

function closeSupporterOverlay() {
    if (!elements.supporterOverlay) return;

    elements.supporterOverlay.setAttribute('data-state', 'hidden');
    elements.supporterOverlay.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('supporter-overlay-open');

    if (overlayKeyListenerActive) {
        document.removeEventListener('keydown', handleOverlayGlobalKeydown);
        overlayKeyListenerActive = false;
    }

    if (activeSupporterTierTrigger && typeof activeSupporterTierTrigger.focus === 'function') {
        activeSupporterTierTrigger.focus({ preventScroll: true });
    }
    activeSupporterTierTrigger = null;
}

function handleOverlayGlobalKeydown(event) {
    if (!elements.supporterOverlay || elements.supporterOverlay.dataset.state !== 'visible') {
        return;
    }

    if (event.key === 'Escape') {
        event.preventDefault();
        closeSupporterOverlay();
        return;
    }

    if (event.key === 'Tab') {
        trapFocusWithinOverlay(event);
    }
}

function trapFocusWithinOverlay(event) {
    if (!elements.supporterOverlayPanel) return;

    const focusableSelectors = [
        'button',
        '[href]',
        'input',
        'select',
        'textarea',
        '[tabindex]:not([tabindex="-1"])'
    ].join(', ');

    const focusableElements = Array.from(
        elements.supporterOverlayPanel.querySelectorAll(focusableSelectors)
    ).filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);

    if (focusableElements.length === 0) {
        event.preventDefault();
        return;
    }

    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    const isShiftPressed = event.shiftKey;
    const currentActive = document.activeElement;

    if (!isShiftPressed && currentActive === lastElement) {
        event.preventDefault();
        firstElement.focus();
    } else if (isShiftPressed && currentActive === firstElement) {
        event.preventDefault();
        lastElement.focus();
    }
}

function getSupporterName(entry) {
    if (!entry) return '';
    if (typeof entry === 'string') return entry;
    if (typeof entry.name === 'string') return entry.name;
    return '';
}

function buildSupporterSegment(data) {
    const segment = document.createElement('div');
    segment.className = 'supporter-segment';

    data.forEach((supporter) => {
        if (!supporter?.name) {
            return;
        }

        const item = document.createElement('span');
        item.className = 'supporter';
        item.setAttribute('role', 'listitem');

        const nameSpan = document.createElement('span');
        nameSpan.className = 'supporter-name';
        nameSpan.textContent = supporter.name;
        item.appendChild(nameSpan);

        segment.appendChild(item);
    });

    return segment;
}

function computeTickerDuration(data, settings) {
    const base = settings?.baseDurationSeconds || 24;
    const increment = settings?.perSupporterSeconds || 2;
    const supportersCount = Array.isArray(data) ? data.length : 0;
    const duration = base + supportersCount * increment;
    return Math.max(duration, base);
}

function applyReducedMotionPreference(track) {
    if (!track) return;

    const setAnimationState = (shouldReduce) => {
        track.dataset.animated = shouldReduce ? 'false' : 'true';
    };

    if (!reduceMotionMediaQuery) {
        setAnimationState(false);
        return;
    }

    setAnimationState(reduceMotionMediaQuery.matches);

    const listener = (event) => setAnimationState(event.matches);
    if (reduceMotionMediaQuery.addEventListener) {
        reduceMotionMediaQuery.addEventListener('change', listener);
    } else if (reduceMotionMediaQuery.addListener) {
        reduceMotionMediaQuery.addListener(listener);
    }
}

function setBrightnessUI(value) {
    const slider = document.getElementById('brightnessLevel');
    const label = document.getElementById('brightnessLevelValue');
    const numeric = Number(value);
    const clamped = Math.min(100, Math.max(0, Number.isFinite(numeric) ? Math.round(numeric) : DEFAULT_BRIGHTNESS));
    if (slider) {
        slider.value = clamped;
    }
    if (label) {
        label.textContent = `${clamped}%`;
    }
}

function updateAutoDimHelp(value) {
    const help = document.getElementById('autoDimTimeoutHelp');
    if (!help) return;
    const numeric = Number(value);
    const clamped = Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : DEFAULT_AUTO_DIM_TIMEOUT;
    if (clamped <= 0) {
        help.textContent = '0 disables auto dimming';
    } else if (clamped === 1) {
        help.textContent = 'Brightness will dim after 1 minute of inactivity';
    } else {
        help.textContent = `Brightness will dim after ${clamped} minutes of inactivity`;
    }
}

function setAutoDimUI(value) {
    const input = document.getElementById('autoDimTimeout');
    const numeric = Number(value);
    const clamped = Math.min(MAX_AUTO_DIM_TIMEOUT, Math.max(0, Number.isFinite(numeric) ? Math.round(numeric) : DEFAULT_AUTO_DIM_TIMEOUT));
    if (input) {
        input.value = clamped;
    }
    updateAutoDimHelp(clamped);
}

async function loadDisplayPreferences() {
    try {
        if (!window.electronAPI?.getSettings) {
            setBrightnessUI(DEFAULT_BRIGHTNESS);
            setAutoDimUI(DEFAULT_AUTO_DIM_TIMEOUT);
            return;
        }
        const settings = await window.electronAPI.getSettings();
        if (settings && typeof settings === 'object') {
            if (settings.displayBrightness !== undefined) {
                setBrightnessUI(settings.displayBrightness);
            } else {
                setBrightnessUI(DEFAULT_BRIGHTNESS);
            }
            if (settings.autoDimTimeout !== undefined) {
                setAutoDimUI(settings.autoDimTimeout);
            } else {
                setAutoDimUI(DEFAULT_AUTO_DIM_TIMEOUT);
            }
        } else {
            setBrightnessUI(DEFAULT_BRIGHTNESS);
            setAutoDimUI(DEFAULT_AUTO_DIM_TIMEOUT);
        }
    } catch (error) {
        console.error('Failed to load display preferences:', error);
        setBrightnessUI(DEFAULT_BRIGHTNESS);
        setAutoDimUI(DEFAULT_AUTO_DIM_TIMEOUT);
    }
}

/**
 * Setup all event listeners
 */
function setupEventListeners() {
    // Upload UI removed in stock-only mode
    
    // Connection
    elements.connectBtn?.addEventListener('click', handleConnection);
    elements.refreshBtn?.addEventListener('click', refreshAvailablePorts);
    
    // Current skin management
    // Settings modal
    elements.settingsBtn?.addEventListener('click', openSettings);
    elements.closeSettings?.addEventListener('click', closeSettings);
    elements.applySettings?.addEventListener('click', () => applyEnhancedSettings());
    elements.saveSettings?.addEventListener('click', () => saveEnhancedSettings());
    elements.resetSettings?.addEventListener('click', resetSettings);
    
    // Close modal when clicking outside
    elements.settingsModal?.addEventListener('click', (e) => {
        if (e.target === elements.settingsModal) {
            closeSettings();
        }
    });

    // Appearance
    elements.applyAppearanceBtn?.addEventListener('click', applyAppearanceFromUI);
    elements.clearAppearanceBtn?.addEventListener('click', async () => {
        if (!window.electronAPI?.applyAppearance) return;
        const rememberOnStartup = elements.rememberAppearance?.checked !== false;
        if (elements.appearanceSkin) {
            elements.appearanceSkin.value = 'stock';
        }
        if (elements.appearanceElement) {
            elements.appearanceElement.value = '';
        }
        ensureSkinSelectionValid('stock');
        const applyResult = await window.electronAPI.applyAppearance({ skin: 'stock', element: '' });
        if (!applyResult?.success) {
            setSkinTierStatus(applyResult?.error || 'Unable to apply skin.', 'error');
            return;
        }
        await window.electronAPI.saveAppearance({ skin: 'stock', element: '', rememberOnStartup });
        setSkinTierStatus('Appearance reset to stock.', 'success');
    });
    elements.unlockSkinBtn?.addEventListener('click', unlockSkinTierFromUI);
    elements.skinTierPassword?.addEventListener('keyup', (event) => {
        if (event.key === 'Enter') {
            unlockSkinTierFromUI();
        }
    });
    elements.showUnlockBtn?.addEventListener('click', () => {
        setUnlockRowVisibility(true, false);
        elements.skinTierPassword?.focus();
    });

    document.getElementById('brightnessLevel')?.addEventListener('input', (event) => {
        setBrightnessUI(event.target.value);
    });
    document.getElementById('autoDimTimeout')?.addEventListener('input', (event) => {
        updateAutoDimHelp(event.target.value);
    });

    elements.supporterOverlayClose?.addEventListener('click', () => closeSupporterOverlay());
    elements.supporterOverlayBackdrop?.addEventListener('click', () => closeSupporterOverlay());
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
            
            // Accept larger, negotiated chunk sizes
            if (transferData.chunk_size && transferData.chunk_size % 3 !== 0) {
                throw new Error(`Invalid chunk size alignment: ${transferData.chunk_size}`);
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
        
        // Stock-only mode: always display stock
        elements.currentSkinName.textContent = 'Stock (Default)';
        updateActiveSkinPreview('stock');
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
    lastTimeSyncMinute = null;
    // Restore skin when connection is established
    if (status.connected) {
        restoreLastUsedSkin();
        applySavedAppearanceOnConnect();
    } else {
        latestEnhancedStats = null;
        updateEnhancedStatsDisplay();
    }
});

// Handle upload progress updates
// Upload progress removed in stock-only mode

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
    
    setBrightnessUI(DEFAULT_BRIGHTNESS);
    setAutoDimUI(DEFAULT_AUTO_DIM_TIMEOUT);
}

/**
 * Stats Update Functions
 */
function startStatsUpdates() {
    updateStats();
    setInterval(updateStats, 500); // Update every 500ms for more responsive UI
}

/**
 * Setup real-time stats event listeners
 */
function setupRealtimeStatsEventListeners() {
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
    window.electronAPI?.onSystemStats?.((_, stats) => {
        window.statsDebug.systemStatsReceived++;
        window.statsDebug.lastSystemStatsTime = Date.now();
        // Real-time system stats received
        
        if (stats && typeof stats === 'object') {
            // Track last update time to prevent polling conflicts
            window.lastStatsUpdate = Date.now();
            
            // Enhanced stats are now handled by the dynamic system on ESP32
            // The ESP32 receives STATS_CONFIG and STATS_DATA commands
            // Enhanced stats received - sent to ESP32 via dynamic system
        } else {
            console.warn('⚠️ Invalid system stats object received:', stats);
        }
    });
    
    // Listen for real-time typing stats
    window.electronAPI?.onTypingStats?.((_, stats) => {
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

    window.electronAPI?.onEnhancedStats?.((_, stats) => {
        handleEnhancedStatsEvent(stats);
    });
}

async function setupKeyboardPermissionHandlers() {
    const banner = elements.keyboardPermissionBanner;
    if (!banner) {
        return;
    }

    if (elements.keyboardPermissionRetry) {
        elements.keyboardPermissionRetry.addEventListener('click', async () => {
            if (!window.electronAPI?.retryKeyboardMonitoring) {
                return;
            }
            elements.keyboardPermissionRetry.disabled = true;
            elements.keyboardPermissionRetry.textContent = 'Checking...';
            try {
                await window.electronAPI.retryKeyboardMonitoring();
            } catch (error) {
                console.error('Retry keyboard monitoring failed:', error);
            } finally {
                elements.keyboardPermissionRetry.disabled = false;
                elements.keyboardPermissionRetry.textContent = 'Check Again';
            }
        });
    }

    if (!window.electronAPI?.getKeyboardPermissionStatus) {
        banner.style.display = 'none';
        return;
    }

    const initialStatus = await window.electronAPI.getKeyboardPermissionStatus();
    updateKeyboardPermissionBanner(initialStatus);

    window.electronAPI.onKeyboardPermissionRequired?.((_, status) => {
        updateKeyboardPermissionBanner(status);
    });

    window.electronAPI.onKeyboardFallback?.((_, payload) => {
        if (!payload) {
            return;
        }

        updateKeyboardPermissionBanner({
            state: payload.reason === 'helper-missing' ? 'helper-missing' : 'permission-required',
            reason: payload.reason || 'general',
            message: payload.message,
            platform: payload.platform,
            error: null
        });
    });
}

function updateKeyboardPermissionBanner(status) {
    const banner = elements.keyboardPermissionBanner;
    const messageEl = elements.keyboardPermissionMessage;
    const retryBtn = elements.keyboardPermissionRetry;

    if (!banner) {
        return;
    }

    const state = status?.state || 'unknown';

    if (!status || state === 'ready' || state === 'unknown') {
        banner.style.display = 'none';
        if (retryBtn) {
            retryBtn.disabled = false;
            retryBtn.textContent = 'Check Again';
        }
        return;
    }

    banner.style.display = '';
    if (messageEl) {
        messageEl.textContent = resolveKeyboardPermissionMessage(status);
    }
    if (retryBtn) {
        const waiting = state === 'retrying';
        retryBtn.disabled = waiting;
        retryBtn.textContent = waiting ? 'Checking...' : 'Check Again';
    }
}

function resolveKeyboardPermissionMessage(status) {
    if (status?.message && typeof status.message === 'string') {
        return status.message;
    }

    const state = status?.state;
    const reason = status?.reason || state;
    const platform = status?.platform;

    if (state === 'retrying') {
        return 'Checking keyboard access...';
    }

    if (reason === 'helper-missing') {
        return 'The macOS keyboard helper is missing. Build it on macOS before running the packaged app.';
    }

    if (reason === 'permission-denied' || state === 'permission-required') {
        if (platform === 'darwin') {
            return 'Grant Bongo Cat access under Input Monitoring and Accessibility in System Settings.';
        }
        return 'Grant global keyboard access to continue.';
    }

    if (reason === 'general' && platform === 'win32') {
        return 'Run Bongo Cat as administrator so keyboard input can be captured.';
    }

    if (status?.error) {
        return `Keyboard monitoring failed: ${status.error}`;
    }

    return 'Keyboard monitoring is currently unavailable.';
}

function handleEnhancedStatsEvent(stats) {
    if (stats && typeof stats === 'object') {
        latestEnhancedStats = stats;
        window.lastStatsUpdate = Date.now();
    }

    if (elements.statsLimitationsNote) {
        if (platformInfo.isMac) {
            const hasLimitations = Array.isArray(stats?.limitations) && stats.limitations.includes('mac-basic-stats');
            elements.statsLimitationsNote.style.display = hasLimitations ? '' : 'none';
        } else {
            elements.statsLimitationsNote.style.display = 'none';
        }
    }

    updateEnhancedStatsDisplay();
}

async function detectPlatform() {
    try {
        if (window.electronAPI?.getPlatform) {
            const platform = await window.electronAPI.getPlatform();
            platformInfo.isMac = platform === 'darwin';
        }
    } catch (error) {
        console.warn('Failed to detect platform:', error);
    }

    handleEnhancedStatsEvent({ limitations: platformInfo.isMac ? ['mac-basic-stats'] : [] });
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
                    console.log('📊 Fallback stats received - enhanced system active');
                    handleEnhancedStatsEvent(stats);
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
                            window.lastValidWPMTime = Date.now();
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

    const minuteKey = now.getHours() * 60 + now.getMinutes();
    if (minuteKey !== lastTimeSyncMinute) {
        lastTimeSyncMinute = minuteKey;
        const syncTime = now.toLocaleTimeString('en-US', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit'
        });
        if (window.electronAPI?.syncTimeNow) {
            Promise.resolve(window.electronAPI.syncTimeNow(syncTime)).catch((error) => {
                console.warn('Failed to sync time with ESP32:', error);
            });
        }
    }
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

// ============================================================================
// ENHANCED STATS CONFIGURATION SYSTEM
// ============================================================================

// Enhanced stats state
let selectedStats = ['cpu', 'memory']; // Default configuration - CPU and Memory for basic monitoring
let appliedStats = [...selectedStats]; // Tracks the configuration currently applied to the ESP32
let maxStatsAllowed = 6;

/**
 * Initialize enhanced stats configuration
 */
function initializeEnhancedStats() {
    console.log('🎛️ Initializing enhanced stats configuration...');
    
    // Load saved configuration
    loadStatsConfiguration();
    
    // Set up event listeners for stat checkboxes
    setupStatsConfigurationEventListeners();
    
    // Set up preset buttons
    setupPresetButtons();
    
    // Initialize preview
    updateStatsPreview();
    
    console.log('✅ Enhanced stats configuration initialized');
}

/**
 * Set up event listeners for stats configuration
 */
function setupStatsConfigurationEventListeners() {
    // Stats checkboxes
    const statCheckboxes = document.querySelectorAll('[data-stat]');
    statCheckboxes.forEach(checkbox => {
        checkbox.addEventListener('change', handleStatSelection);
    });
}

/**
 * Set up preset button event listeners
 */
function setupPresetButtons() {
    const presetButtons = document.querySelectorAll('[data-preset]');
    presetButtons.forEach(button => {
        button.addEventListener('click', (e) => {
            const preset = e.target.dataset.preset;
            applyPreset(preset);
        });
    });
}

/**
 * Handle individual stat selection
 */
function handleStatSelection(event) {
    const statType = event.target.dataset.stat;
    const isChecked = event.target.checked;
    
    if (isChecked) {
        // Check if we can add more stats
        if (selectedStats.length >= maxStatsAllowed) {
            event.target.checked = false;
            showStatus(`Maximum ${maxStatsAllowed} stats allowed`, 'warning');
            return;
        }
        
        // Add stat to selection
        if (!selectedStats.includes(statType)) {
            selectedStats.push(statType);
        }
    } else {
        // Remove stat from selection
        selectedStats = selectedStats.filter(stat => stat !== statType);
    }
    
    // Update UI
    updateStatsCounter();
    updateSelectedStatsSummary();
    updateStatsPreview();
    updateCheckboxStates();
    updateEnhancedStatsDisplay();
    
    console.log('📊 Stats selection updated:', selectedStats);
}

/**
 * Apply preset configuration
 */
function applyPreset(preset) {
    console.log('🎯 Applying preset:', preset);
    
    switch (preset) {
        case 'basic':
            selectedStats = ['cpu', 'memory'];
            break;
        case 'gaming':
            selectedStats = ['cpu', 'gpu', 'cpu_temp', 'gpu_temp'];
            break;
        case 'monitoring':
            selectedStats = ['cpu', 'memory', 'gpu', 'uptime'];
            break;
        case 'clear':
            selectedStats = [];
            break;
        default:
            console.warn('Unknown preset:', preset);
            return;
    }
    
    // Update UI
    updateCheckboxesFromSelection();
    updateStatsCounter();
    updateSelectedStatsSummary();
    updateStatsPreview();
    updateCheckboxStates();
    updateEnhancedStatsDisplay();
    
    showStatus(`Applied ${preset} preset configuration`, 'success');
}

/**
 * Update checkboxes based on current selection
 */
function updateCheckboxesFromSelection() {
    const statCheckboxes = document.querySelectorAll('[data-stat]');
    statCheckboxes.forEach(checkbox => {
        const statType = checkbox.dataset.stat;
        checkbox.checked = selectedStats.includes(statType);
    });
}

/**
 * Update the enhanced stats display to show current configuration
 */
function arraysEqualIgnoreOrder(arr1, arr2) {
    if (!Array.isArray(arr1) || !Array.isArray(arr2)) {
        return false;
    }
    if (arr1.length !== arr2.length) {
        return false;
    }
    const normalizedA = [...arr1].sort();
    const normalizedB = [...arr2].sort();
    return normalizedA.every((value, index) => value === normalizedB[index]);
}

function formatStatValue(value, { unit = '%', decimals = 0, suffix = '' } = {}) {
    if (typeof value !== 'number' || Number.isNaN(value)) {
        return null;
    }
    const rounded = decimals > 0 ? Number(value.toFixed(decimals)).toString() : Math.round(value).toString();
    return `${rounded}${unit}${suffix}`;
}

function buildEnhancedStatsSummary() {
    if (!latestEnhancedStats || typeof latestEnhancedStats !== 'object') {
        return null;
    }

    const activeStatsSource = (Array.isArray(appliedStats) && appliedStats.length > 0)
        ? appliedStats
        : (Array.isArray(selectedStats) && selectedStats.length > 0 ? selectedStats : ['cpu', 'memory']);
    const activeStats = [...new Set(activeStatsSource)];
    const summaryParts = [];

    const pushIfValue = (label, value, options) => {
        const formatted = formatStatValue(value, options);
        if (formatted) {
            summaryParts.push(`${label}:${formatted}`);
        }
    };

    activeStats.forEach((stat) => {
        switch (stat) {
            case 'cpu':
                pushIfValue('CPU', latestEnhancedStats.cpu?.usage, { unit: '%', decimals: 0 });
                break;
            case 'cpu_temp':
                pushIfValue('CPU', latestEnhancedStats.cpu?.temperature, { unit: '°C', decimals: 0 });
                break;
            case 'memory':
                pushIfValue('RAM', latestEnhancedStats.memory?.usage, { unit: '%', decimals: 0 });
                break;
            case 'gpu':
                pushIfValue('GPU', latestEnhancedStats.gpu?.usage, { unit: '%', decimals: 0 });
                break;
            case 'gpu_temp':
                pushIfValue('GPU', latestEnhancedStats.gpu?.temperature, { unit: '°C', decimals: 0 });
                break;
            case 'uptime': {
                const uptimeHours = latestEnhancedStats.system?.uptime;
                if (typeof uptimeHours === 'number' && !Number.isNaN(uptimeHours)) {
                    const rounded = uptimeHours >= 10 ? Math.round(uptimeHours) : Math.round(uptimeHours * 10) / 10;
                    summaryParts.push(`Uptime ${rounded}h`);
                }
                break;
            }
            default:
                break;
        }
    });

    if (summaryParts.length === 0) {
        pushIfValue('CPU', latestEnhancedStats.cpu?.usage, { unit: '%', decimals: 0 });
        pushIfValue('RAM', latestEnhancedStats.memory?.usage, { unit: '%', decimals: 0 });
    }

    if (summaryParts.length === 0) {
        return activeStats.length > 0 ? 'Waiting for stats…' : null;
    }

    const MAX_ITEMS = 3;
    return summaryParts.slice(0, MAX_ITEMS).join(' · ');
}

function updateEnhancedStatsDisplay() {
    if (!elements.enhancedStatsValue) {
        return;
    }

    const pendingChanges = !arraysEqualIgnoreOrder(selectedStats, appliedStats);
    if (pendingChanges) {
        elements.enhancedStatsValue.dataset.pending = 'true';
        elements.enhancedStatsValue.setAttribute('title', 'Pending changes – click Apply to sync stats with your device');
    } else {
        delete elements.enhancedStatsValue.dataset.pending;
        elements.enhancedStatsValue.removeAttribute('title');
    }

    const liveSummary = buildEnhancedStatsSummary();
    if (liveSummary) {
        elements.enhancedStatsValue.textContent = liveSummary;
        if (liveSummary === 'Waiting for stats…') {
            elements.enhancedStatsValue.dataset.state = 'pending';
        } else {
            elements.enhancedStatsValue.dataset.state = 'live';
        }
        return;
    }

    if (selectedStats.length === 0) {
        elements.enhancedStatsValue.textContent = platformInfo.isMac ? 'None selected (macOS limited)' : 'None selected';
    } else {
        const statLabels = selectedStats.map(stat => {
            switch(stat) {
                case 'cpu': return 'CPU';
                case 'cpu_temp': return 'CPU Temp';
                case 'memory': return 'Memory';
                case 'gpu': return 'GPU';
                case 'gpu_temp': return 'GPU Temp';
                case 'uptime': return 'Uptime';
                default: return stat.toUpperCase();
            }
        });
        const suffix = platformInfo.isMac ? ' (macOS limited)' : '';
        elements.enhancedStatsValue.textContent = `${statLabels.join(', ')} → ESP32${suffix}`;
    }
    delete elements.enhancedStatsValue.dataset.state;
}

/**
 * Update stats counter display
 */
function updateStatsCounter() {
    const counterElement = document.getElementById('selectedStatsCount');
    if (counterElement) {
        counterElement.textContent = selectedStats.length;
        
        // Update counter styling based on selection
        const counterContainer = counterElement.parentElement;
        
        // Remove all existing classes
        counterContainer.classList.remove('full', 'has-selection');
        
        // Add appropriate class based on count
        if (selectedStats.length >= maxStatsAllowed) {
            counterContainer.classList.add('full');
        } else if (selectedStats.length > 0) {
            counterContainer.classList.add('has-selection');
        }
    }
}

/**
 * Update the selected stats summary display
 */
function updateSelectedStatsSummary() {
    const summaryElement = document.getElementById('selectedStatsSummary');
    const tagsContainer = document.getElementById('selectedStatsTags');
    
    if (!summaryElement || !tagsContainer) return;
    
    // Show/hide summary based on selection
    if (selectedStats.length === 0) {
        summaryElement.style.display = 'none';
        return;
    }
    
    summaryElement.style.display = 'block';
    
    // Clear existing tags
    tagsContainer.innerHTML = '';
    
    // Create tags for selected stats
    selectedStats.forEach(statType => {
        const statInfo = getStatDisplayInfo(statType);
        const tag = document.createElement('div');
        tag.className = 'summary-tag';
        
        // Get icon from the checkbox label
        const checkbox = document.querySelector(`[data-stat="${statType}"]`);
        const icon = checkbox?.parentElement.querySelector('.stat-icon')?.textContent || '📊';
        
        tag.innerHTML = `${icon} ${statInfo.label}`;
        tagsContainer.appendChild(tag);
    });
}

/**
 * Update checkbox disabled states based on selection limit
 */
function updateCheckboxStates() {
    const statCheckboxes = document.querySelectorAll('[data-stat]');
    const isLimitReached = selectedStats.length >= maxStatsAllowed;
    
    statCheckboxes.forEach(checkbox => {
        const statType = checkbox.dataset.stat;
        const isSelected = selectedStats.includes(statType);
        
        // Disable unchecked checkboxes if limit is reached
        checkbox.disabled = isLimitReached && !isSelected;
    });
}

/**
 * Update ESP32 preview display
 */
function updateStatsPreview() {
    const previewContainer = document.getElementById('esp32Preview');
    const previewLayout = document.getElementById('previewLayout');
    
    if (!previewContainer || !previewLayout) return;
    
    const count = selectedStats.length;
    
    // Clear previous content
    previewContainer.innerHTML = '';
    
    if (count === 0) {
        previewContainer.innerHTML = '<div class="preview-content"><div class="preview-note">Select stats to see preview</div></div>';
        previewLayout.textContent = 'No layout selected';
        return;
    }
    
    // Create preview content
    const content = document.createElement('div');
    content.className = 'preview-content';
    
    // Check if WPM/Time are enabled in settings
    const showWpm = document.getElementById('showWpm')?.checked !== false; // Default true
    const showTime = document.getElementById('showTime')?.checked !== false; // Default true
    
    // Adjust Y position based on WPM/Time visibility
    const yPos = (showWpm || showTime) ? 25 : 5; // STATS_BELOW_Y : STATS_TOP_Y
    content.style.top = `${yPos}px`;
    
    // Add WPM and Time overlays if enabled
    let overlayHTML = '';
    if (showWpm) {
        overlayHTML += '<div class="preview-wpm">WPM: 45</div>';
    }
    if (showTime) {
        overlayHTML += '<div class="preview-time">14:30</div>';
    }
    content.innerHTML = overlayHTML;
    
    // Determine layout class
    let layoutClass = '';
    let layoutName = '';
    
    switch (count) {
        case 1:
            layoutClass = 'preview-layout-single';
            layoutName = 'Single (Left Aligned)';
            break;
        case 2:
            layoutClass = 'preview-layout-dual';
            layoutName = 'Dual (Horizontal Row)';
            break;
        case 3:
            layoutClass = 'preview-layout-triple';
            layoutName = 'Triple (Horizontal Row)';
            break;
        case 4:
            layoutClass = 'preview-layout-quad';
            layoutName = 'Quad (2 Rows × 2 Cols)';
            break;
        case 5:
            layoutClass = 'preview-layout-penta';
            layoutName = 'Penta (3+2 Layout)';
            break;
        case 6:
            layoutClass = 'preview-layout-hexa';
            layoutName = 'Hexa (3×2 Grid)';
            break;
    }
    
    // Add layout class
    content.classList.add(layoutClass);
    
    // Create stat preview elements
    selectedStats.forEach(statType => {
        const statElement = document.createElement('div');
        statElement.className = `preview-stat ${statType}`;
        
        // Get stat display info
        const statInfo = getStatDisplayInfo(statType);
        statElement.textContent = `${statInfo.label}: ${statInfo.sampleValue}${statInfo.unit}`;
        
        content.appendChild(statElement);
    });
    
    previewContainer.appendChild(content);
    previewLayout.textContent = layoutName;
}

/**
 * Get display information for a stat type
 */
function getStatDisplayInfo(statType) {
    const statMap = {
        cpu: { label: 'CPU', unit: '%', sampleValue: '45' },
        cpu_temp: { label: 'CT', unit: 'C', sampleValue: '62' },
        memory: { label: 'RAM', unit: '%', sampleValue: '67' },
        gpu: { label: 'GPU', unit: '%', sampleValue: '78' },
        gpu_temp: { label: 'GT', unit: 'C', sampleValue: '72' },

        uptime: { label: 'UP', unit: 'h', sampleValue: '147' }
    };
    
    return statMap[statType] || { label: 'UNK', unit: '', sampleValue: '0' };
}

/**
 * Update LHM (LibreHardwareMonitor) status indicator
 */
function updateLhmStatus() {
    if (!elements.lhmStatus || !elements.lhmStatusIcon || !elements.lhmStatusText) return;
    
    // Request LHM status from main process
    if (window.electronAPI?.getLhmStatus) {
        window.electronAPI.getLhmStatus().then(status => {
            const { isAvailable, isRunning, consecutiveFailures } = status || {};
            
            // Remove all status classes
            elements.lhmStatus.classList.remove('available', 'unavailable', 'checking');
            
            if (isAvailable && consecutiveFailures < 3) {
                elements.lhmStatus.classList.add('available');
                elements.lhmStatusIcon.textContent = '✅';
                elements.lhmStatusText.textContent = 'LHM: Active';
            } else if (isRunning && consecutiveFailures >= 3) {
                elements.lhmStatus.classList.add('checking');
                elements.lhmStatusIcon.textContent = '⚠️';
                elements.lhmStatusText.textContent = 'LHM: Limited';
            } else {
                elements.lhmStatus.classList.add('unavailable');
                elements.lhmStatusIcon.textContent = '❌';
                elements.lhmStatusText.textContent = 'LHM: Unavailable';
            }
        }).catch(error => {
            // Fallback for older versions without LHM status
            elements.lhmStatus.classList.remove('available', 'unavailable', 'checking');
            elements.lhmStatus.classList.add('checking');
            elements.lhmStatusIcon.textContent = '🔧';
            elements.lhmStatusText.textContent = 'LHM: Unknown';
        });
    } else {
        // No API available
        elements.lhmStatus.classList.remove('available', 'unavailable', 'checking');
        elements.lhmStatus.classList.add('unavailable');
        elements.lhmStatusIcon.textContent = '❌';
        elements.lhmStatusText.textContent = 'LHM: Not supported';
    }
}

// Update LHM status every 5 seconds
setInterval(updateLhmStatus, 5000);

// Update LHM status on initial load
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(updateLhmStatus, 1000); // Wait a bit for main process to initialize
});

/**
 * Save stats configuration to localStorage
 */
function saveStatsConfiguration() {
    try {
        localStorage.setItem('enhancedStatsConfig', JSON.stringify(selectedStats));
        console.log('💾 Saved enhanced stats configuration:', selectedStats);
    } catch (error) {
        console.error('Failed to save stats configuration:', error);
    }
}

/**
 * Load stats configuration from localStorage
 */
function loadStatsConfiguration() {
    try {
        const saved = localStorage.getItem('enhancedStatsConfig');
        if (saved) {
            selectedStats = JSON.parse(saved);
            if (Array.isArray(selectedStats) && selectedStats.length > 0) {
                appliedStats = [...selectedStats];
            } else {
                selectedStats = ['cpu', 'memory'];
                appliedStats = [...selectedStats];
            }
            console.log('📂 Loaded enhanced stats configuration:', selectedStats);
            
            // Update UI
            updateCheckboxesFromSelection();
            updateStatsCounter();
            updateSelectedStatsSummary();
            updateCheckboxStates();
            updateEnhancedStatsDisplay();
        }
    } catch (error) {
        console.error('Failed to load stats configuration:', error);
        selectedStats = ['cpu', 'memory']; // Fallback to default
        appliedStats = [...selectedStats];
    }
}

/**
 * Enhanced apply settings function
 */
async function applyEnhancedSettings(options = {}) {
    try {
        const brightnessInput = document.getElementById('brightnessLevel');
        const autoDimInput = document.getElementById('autoDimTimeout');
        const brightnessValue = Math.min(100, Math.max(0, Math.round(Number(brightnessInput?.value ?? DEFAULT_BRIGHTNESS))));
        const autoDimValue = Math.min(
            MAX_AUTO_DIM_TIMEOUT,
            Math.max(0, Math.round(Number(autoDimInput?.value ?? DEFAULT_AUTO_DIM_TIMEOUT)))
        );
        const persist = options && options.persist === true;

        const settings = {
            // Basic display settings
            showWpm: document.getElementById('showWpm')?.checked,
            showTime: document.getElementById('showTime')?.checked,
            timeFormat: document.getElementById('timeFormat')?.value,
            sleepTimeout: document.getElementById('sleepTimeout')?.value,
            brightness: brightnessValue,
            autoDimTimeout: autoDimValue,
            persist,
            
            // Enhanced stats configuration
            selectedStats: selectedStats
        };
        
        console.log('🎛️ Applying enhanced settings:', settings);
        
        const result = await window.electronAPI.applyEnhancedSettings(settings);
        if (result?.success) {
            showStatus('Enhanced settings applied successfully', 'success');
            saveStatsConfiguration();
            appliedStats = [...selectedStats];
            // Force immediate stats update
            updateEnhancedStatsDisplay();
        } else {
            showStatus('Failed to apply settings: ' + result.error, 'error');
        }
        return result;
    } catch (error) {
        console.error('Failed to apply enhanced settings:', error);
        showStatus('Failed to apply settings: ' + error.message, 'error');
        return { success: false, error: error.message };
    }
}

/**
 * Enhanced save settings function
 */
async function saveEnhancedSettings() {
    try {
        const result = await applyEnhancedSettings({ persist: true });
        if (result?.success) {
            closeSettings();
            showStatus('Settings saved successfully', 'success');
        } else if (result?.error) {
            showStatus('Failed to save settings: ' + result.error, 'error');
        }
    } catch (error) {
        console.error('Failed to save enhanced settings:', error);
        showStatus('Failed to save settings: ' + error.message, 'error');
    }
}

// Initialize enhanced stats when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    // Wait a bit for other initializations to complete
    setTimeout(() => {
        initializeEnhancedStats();
        updateEnhancedStatsDisplay(); // Show initial configuration
    }, 100);
});

// Update the existing settings functions to use enhanced versions
// Override the original functions
const originalApplySettings = window.applySettings || applySettings;
const originalSaveSettings = window.saveSettings || saveSettings;

// Replace with enhanced versions
window.applySettings = applyEnhancedSettings;
window.saveSettings = saveEnhancedSettings;

// Debug function for troubleshooting stats issues
window.debugStats = function() {
    console.log('🔍 STATS DEBUG REPORT');
    console.log('====================');
    console.log('Real-time events:', window.statsDebug);
    console.log('Last stats update:', window.lastStatsUpdate ? new Date(window.lastStatsUpdate).toLocaleTimeString() : 'Never');
    console.log('Last valid WPM:', window.lastValidWPM || 'None');
    console.log('Current displayed values:');
    console.log('  WPM:', elements.wpmValue?.textContent || 'N/A');
    console.log('  Time:', elements.timeValue?.textContent || 'N/A');
    console.log('  Enhanced Stats:', elements.enhancedStatsValue?.textContent || 'N/A');
    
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

// =========================
// Appearance (attire) logic
// =========================
function setSkinTierStatus(message, type = 'info') {
    if (!elements.skinTierStatus) return;
    const className = type ? `helper-text ${type}` : 'helper-text';
    elements.skinTierStatus.className = className;
    elements.skinTierStatus.textContent = message || '';
}

function setUnlockRowVisibility(visible, allowToggle) {
    const toggleVisible = typeof allowToggle === 'boolean' ? allowToggle : !visible;
    if (elements.skinTierInputRow) {
        elements.skinTierInputRow.style.display = visible ? (skinTierInputRowDefaultDisplay || '') : 'none';
    }
    if (elements.showUnlockBtn) {
        elements.showUnlockBtn.style.display = toggleVisible ? 'inline-flex' : 'none';
    }
    if (!visible && elements.skinTierPassword) {
        elements.skinTierPassword.value = '';
    }
}

function updateSkinUnlockUI() {
    const tier = skinAccessState?.tier ?? 1;
    const maxTier = skinAccessState?.maxTier ?? 3;
    if (elements.skinTierLabel) {
        const prefix = tier >= maxTier ? 'Skin access' : 'Unlock higher tiers';
        elements.skinTierLabel.textContent = `${prefix} (Tier ${tier}/${maxTier})`;
    }

    if (tier >= maxTier) {
        setUnlockRowVisibility(false, false);
    } else {
        setUnlockRowVisibility(false, true);
    }
}

function rebuildSkinOptions() {
    if (!elements.appearanceSkin) return;
    const select = elements.appearanceSkin;
    const allowed = (skinAccessState?.allowedSkins && skinAccessState.allowedSkins.length)
        ? skinAccessState.allowedSkins
        : [...DEFAULT_ALLOWED_SKINS];
    const previousValue = (select.value || 'stock').toLowerCase();
    select.innerHTML = '';
    allowed.forEach((skin) => {
        const option = document.createElement('option');
        option.value = skin;
        option.textContent = skin;
        select.appendChild(option);
    });
    if (allowed.includes(previousValue)) {
        select.value = previousValue;
    } else {
        select.value = allowed[0] || 'stock';
    }
}

function ensureSkinSelectionValid(preferredSkin) {
    if (!elements.appearanceSkin) return 'stock';
    const allowed = (skinAccessState?.allowedSkins && skinAccessState.allowedSkins.length)
        ? skinAccessState.allowedSkins
        : [...DEFAULT_ALLOWED_SKINS];
    const normalized = (preferredSkin || '').toLowerCase();
    const resolved = allowed.includes(normalized) ? normalized : (allowed[0] || 'stock');
    elements.appearanceSkin.value = resolved;
    return resolved;
}

async function refreshSkinAccess(options = {}) {
    const { customMessage, messageType = 'info' } = options || {};
    if (!window.electronAPI?.getSkinAccess) {
        skinAccessState = {
            tier: 1,
            allowedSkins: [...DEFAULT_ALLOWED_SKINS],
            maxTier: 3
        };
        rebuildSkinOptions();
        updateSkinUnlockUI();
        setSkinTierStatus(customMessage || 'Tier 1 access (default skins).', messageType);
        const resolved = ensureSkinSelectionValid(elements.appearanceSkin?.value);
        return skinAccessState;
    }
    try {
        const result = await window.electronAPI.getSkinAccess();
        if (result && result.success !== false) {
            skinAccessState.tier = result.tier ?? 1;
            skinAccessState.allowedSkins = Array.isArray(result.allowedSkins) && result.allowedSkins.length
                ? result.allowedSkins.map((skin) => skin.toLowerCase())
                : [...DEFAULT_ALLOWED_SKINS];
            skinAccessState.maxTier = result.maxTier ?? 3;
            rebuildSkinOptions();
            updateSkinUnlockUI();
            let message = customMessage;
            let type = messageType;
            if (!message) {
                if (skinAccessState.tier >= skinAccessState.maxTier) {
                    message = `All skins unlocked: ${skinAccessState.allowedSkins.join(', ')}.`;
                    type = 'success';
                } else if (skinAccessState.tier > 1) {
                    message = `Tier ${skinAccessState.tier} unlocked. Allowed skins: ${skinAccessState.allowedSkins.join(', ')}.`;
                    type = 'success';
                    if (elements.showUnlockBtn && elements.showUnlockBtn.style.display !== 'none') {
                        message += ' Click "Enter password" to unlock another tier.';
                    }
                } else {
                    message = `Tier 1 access (default skins): ${skinAccessState.allowedSkins.join(', ')}.`;
                    type = 'info';
                }
            }
            setSkinTierStatus(message, type || 'info');
        } else {
            throw new Error(result?.error || 'Unknown error');
        }
    } catch (error) {
        console.error('Failed to refresh skin access:', error);
        skinAccessState = {
            tier: 1,
            allowedSkins: [...DEFAULT_ALLOWED_SKINS],
            maxTier: 3
        };
        rebuildSkinOptions();
        updateSkinUnlockUI();
        const message = customMessage || 'Using default Tier 1 skins.';
        setSkinTierStatus(message, 'warning');
    }
    const currentSkin = ensureSkinSelectionValid(elements.appearanceSkin?.value);
    return skinAccessState;
}

async function unlockSkinTierFromUI() {
    if (!window.electronAPI?.unlockSkinTier) return;
    const password = elements.skinTierPassword?.value || '';
    if (!password.trim()) {
        setSkinTierStatus('Enter a password to unlock higher tiers.', 'warning');
        return;
    }
    try {
        const result = await window.electronAPI.unlockSkinTier(password.trim());
        if (!result?.success) {
            setSkinTierStatus(result?.error || 'Invalid password.', 'error');
            return;
        }
        elements.skinTierPassword.value = '';
        const message = result.upgraded
            ? `Tier ${result.tier} unlocked!`
            : `Tier ${result.tier} is already unlocked.`;
        await refreshSkinAccess({ customMessage: message, messageType: 'success' });
        const resolved = ensureSkinSelectionValid(elements.appearanceSkin?.value);
    } catch (error) {
        console.error('Failed to unlock skin tier:', error);
        setSkinTierStatus('Unexpected error unlocking tier.', 'error');
    }
}

async function loadAppearanceToUI() {
    try {
        const ap = await window.electronAPI?.getAppearance?.();
        const skinName = (ap?.skin || 'stock').toLowerCase();
        const elementName = (ap?.element || '').toLowerCase();
        const resolvedSkin = ensureSkinSelectionValid(skinName);
        if (resolvedSkin !== skinName) {
            setSkinTierStatus(`Skin '${skinName}' is locked. Using '${resolvedSkin}' instead.`, 'warning');
        }
        if (elements.appearanceElement) {
            elements.appearanceElement.value = elementName;
        }
        if (elements.rememberAppearance) {
            elements.rememberAppearance.checked = ap?.rememberOnStartup !== false;
        }
    } catch (e) {
        console.warn('Failed to load appearance:', e);
    }
}

async function applyAppearanceFromUI() {
    try {
        const skin = elements.appearanceSkin?.value || 'stock';
        const element = elements.appearanceElement?.value || '';
        const rememberOnStartup = elements.rememberAppearance?.checked !== false;
        if (!window.electronAPI?.applyAppearance) return;
        const applyResult = await window.electronAPI.applyAppearance({ skin, element });
        if (!applyResult?.success) {
            setSkinTierStatus(applyResult?.error || 'Unable to apply skin for this tier.', 'error');
            await refreshSkinAccess();
            const resolved = ensureSkinSelectionValid(skin);
            return;
        }
        const saveResult = await window.electronAPI.saveAppearance({ skin, element, rememberOnStartup });
        if (saveResult?.success) {
            if (saveResult.downgraded) {
                const resolvedSkin = ensureSkinSelectionValid(saveResult.skin);
                setSkinTierStatus(`Skin locked. Saved appearance reverted to '${resolvedSkin}'.`, 'warning');
            } else {
                setSkinTierStatus('Appearance applied successfully.', 'success');
            }
        } else if (saveResult && saveResult.error) {
            setSkinTierStatus(saveResult.error, 'error');
        }
    } catch (e) {
        console.error('Failed to apply appearance:', e);
        setSkinTierStatus('Failed to apply appearance.', 'error');
    }
}

async function applySavedAppearanceOnConnect() {
    try {
        const ap = await window.electronAPI?.getAppearance?.();
        if (ap && ap.rememberOnStartup) {
            const skin = (ap.skin || 'stock').trim();
            const element = (ap.element || '').trim();
            const result = await window.electronAPI.applyAppearance({ skin, element });
            if (!result?.success) {
                console.warn('Saved appearance uses locked skin:', result?.error);
                await refreshSkinAccess({ customMessage: 'Saved skin locked. Using current tier skins.', messageType: 'warning' });
                const resolved = ensureSkinSelectionValid();
            }
        }
    } catch (e) {
        console.warn('Failed to auto-apply appearance on connect:', e);
    }
}
