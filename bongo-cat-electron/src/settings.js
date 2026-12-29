const Store = require('electron-store');
const { normalizeDisplaySettings } = require('./display-settings');
const { normalizePet, normalizePetColor } = require('./pets');
const { isExtraOutfit } = require('./extra-outfits');

const DEFAULT_BRIGHTNESS = 100;
const DEFAULT_AUTO_DIM_TIMEOUT = 5;

/**
 * Settings Manager for Bongo Cat Electron App
 * Handles persistent storage of user preferences
 */
// The furs the author of the cat's program drew; the app offers only these
const AUTHORS_FURS = ['stock', 'siamese', 'cyber', 'demon'];

class SettingsManager {
    constructor(StoreClass = Store) {
        // Initialize electron-store with schema validation
        this.store = new StoreClass({
            name: 'bongo-cat-settings-v2',
            schema: {
                updateInterval: {
                    type: 'number',
                    minimum: 100,
                    maximum: 10000,
                    default: 1000
                },
                minimizeToTray: {
                    type: 'boolean',
                    default: true
                },
                startMinimized: {
                    type: 'boolean',
                    default: false
                },
                lastUsedPort: {
                    type: 'string',
                    default: ''
                },
                lastUsedDevice: {
                    type: 'object',
                    default: {}
                },
                display: {
                    type: 'object',
                    default: {}
                },
                appearance: {
                    type: 'object',
                    properties: {
                        skin: { type: 'string', default: 'stock' },
                        element: { type: 'string', default: '' },
                        rememberOnStartup: { type: 'boolean', default: true }
                    },
                    default: {
                        skin: 'stock',
                        element: '',
                        rememberOnStartup: true
                    }
                },
                displayBrightness: {
                    type: 'number',
                    minimum: 0,
                    maximum: 100,
                    default: DEFAULT_BRIGHTNESS
                },
                autoDimTimeout: {
                    type: 'number',
                    minimum: 0,
                    maximum: 240,
                    default: DEFAULT_AUTO_DIM_TIMEOUT
                },
                esp32Settings: {
                    type: 'object',
                    properties: {
                        baudRate: {
                            type: 'number',
                            default: 921600
                        },
                        timeout: {
                            type: 'number',
                            default: 1000
                        },
                        autoReconnect: {
                            type: 'boolean',
                            default: true
                        }
                    },
                    default: {
                        baudRate: 921600,
                        timeout: 1000,
                        autoReconnect: true
                    }
                }
            }
        });
        
        console.log('Settings Manager initialized');
    }

    /**
     * Get all settings
     */
    getAllSettings() {
        try {
            return this.store.store;
        } catch (error) {
            console.error('Failed to get settings:', error);
            return this.getDefaultSettings();
        }
    }

    /**
     * Get default settings
     */
    getDefaultSettings() {
        return {
            updateInterval: 1000,
            minimizeToTray: true,
            startMinimized: false,
            lastUsedPort: '',
            displayBrightness: DEFAULT_BRIGHTNESS,
            autoDimTimeout: DEFAULT_AUTO_DIM_TIMEOUT,
            esp32Settings: {
                baudRate: 921600,
                timeout: 1000,
                autoReconnect: true
            }
        };
    }

    /**
     * Get specific setting value
     */
    get(key, defaultValue = null) {
        try {
            return this.store.get(key, defaultValue);
        } catch (error) {
            console.error(`Failed to get setting ${key}:`, error);
            return defaultValue;
        }
    }

    /**
     * Set specific setting value
     */
    set(key, value) {
        try {
            this.store.set(key, value);
            console.log(`Setting updated: ${key} = ${value}`);
            return true;
        } catch (error) {
            console.error(`Failed to set setting ${key}:`, error);
            return false;
        }
    }

    /**
     * Update multiple settings at once
     */
    updateSettings(newSettings) {
        try {
            // Validate and merge with existing settings
            const currentSettings = this.getAllSettings();
            const updatedSettings = { ...currentSettings, ...newSettings };
            
            // Set each setting individually to trigger validation
            for (const [key, value] of Object.entries(newSettings)) {
                this.store.set(key, value);
            }
            
            console.log('Settings updated successfully:', newSettings);
            return true;
        } catch (error) {
            console.error('Failed to update settings:', error);
            return false;
        }
    }

    /**
     * Reset all settings to defaults
     */
    resetToDefaults() {
        try {
            this.store.clear();
            console.log('Settings reset to defaults');
            return true;
        } catch (error) {
            console.error('Failed to reset settings:', error);
            return false;
        }
    }

    /**
     * Get ESP32 specific settings
     */
    getESP32Settings() {
        return this.get('esp32Settings', {
            baudRate: 921600,
            timeout: 1000,
            autoReconnect: true
        });
    }

    /**
     * Update ESP32 specific settings
     */
    updateESP32Settings(esp32Settings) {
        const currentESP32Settings = this.getESP32Settings();
        const updatedESP32Settings = { ...currentESP32Settings, ...esp32Settings };
        return this.set('esp32Settings', updatedESP32Settings);
    }

    /**
     * Appearance settings (skin/element)
     */
    getAppearance() {
        const saved = this.get('appearance', { skin: 'stock', element: '', rememberOnStartup: true });
        // Earlier versions had other furs and outfits. A choice of one that is gone
        // falls back to the plain cat, so that nothing points at a picture that is no longer there
        const isGone = typeof saved.element !== 'string' || (saved.element.startsWith('extra:') && !isExtraOutfit(saved.element));
        const element = isGone ? '' : saved.element;
        return { ...saved, skin: AUTHORS_FURS.includes(saved.skin) ? saved.skin : 'stock', element, pet: normalizePet(saved.pet), petColor: normalizePetColor(saved.petColor) };
    }

    setAppearance(appearance) {
        const current = this.getAppearance();
        const updated = { ...current, ...(appearance || {}) };
        return this.set('appearance', {
            skin: updated.skin || 'stock',
            element: updated.element || '',
            pet: normalizePet(updated.pet),
            petColor: normalizePetColor(updated.petColor),
            rememberOnStartup: updated.rememberOnStartup !== false
        });
    }

    /**
     * Remember the connected device: { path, vendorId, productId, serialNumber }
     */
    saveRememberedDevice(device) {
        return this.set('lastUsedPort', device.path) && this.set('lastUsedDevice', device);
    }

    /**
     * Get the device to reconnect to. Older versions saved only its port name.
     */
    getRememberedDevice() {
        const path = this.get('lastUsedPort', '');
        const device = this.get('lastUsedDevice', {});
        return device.path === path ? device : { path };
    }

    /**
     * What the cat's screen shows and how. Settings never chosen by the user are left out.
     */
    getDisplaySettings() {
        // Older versions kept these two on their own and wrote the defaults to the file
        // by themselves, so a default there does not mean that the user chose it
        const ifChosen = (value, defaultValue) => (value === defaultValue ? undefined : value);
        return normalizeDisplaySettings({
            brightness: ifChosen(this.get('displayBrightness'), DEFAULT_BRIGHTNESS),
            autoDimTimeout: ifChosen(this.get('autoDimTimeout'), DEFAULT_AUTO_DIM_TIMEOUT),
            ...this.get('display', {})
        });
    }

    /**
     * Save the given display settings and keep the others
     */
    saveDisplaySettings(changes) {
        return this.set('display', { ...this.get('display', {}), ...normalizeDisplaySettings(changes) });
    }

    /**
     * Get update interval for monitoring
     */
    getUpdateInterval() {
        return this.get('updateInterval', 1000);
    }

    /**
     * Check if app should start minimized
     */
    shouldStartMinimized() {
        return this.get('startMinimized', false);
    }

    /**
     * Check if app should minimize to tray
     */
    shouldMinimizeToTray() {
        return this.get('minimizeToTray', true);
    }
}

module.exports = SettingsManager;