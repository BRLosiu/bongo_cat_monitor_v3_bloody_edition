const { ON_CAT } = require('./typing-log');

// The count of pressed keys used to be one of them; it now belongs to the typing statistics beside the clock
const STAT_TYPES = ['cpu', 'cpu_temp', 'memory', 'gpu', 'gpu_temp'];

const toLimitedInt = (min, max) => (value) => {
    if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return undefined;
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : undefined;
};
const toBoolean = (value) => (typeof value === 'boolean' ? value : undefined);
// A colour of the user's own as #rrggbb, or '' for the one the theme has
const toColor = (value) => (value === '' || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) ? value.toLowerCase() : undefined);

// Versions 1.4 and 1.5 called them bars and classic; the classic screen was the white one
const SCREEN_STYLES = new Map([['dark', 'dark'], ['light', 'light'], ['bars', 'dark'], ['classic', 'light']]);

const NORMALIZERS = {
    screenStyle: (value) => SCREEN_STYLES.get(value),
    showWpm: toBoolean,
    // Which number about typing stands beside the clock; it is sent together with its value, like the stats
    typingOnCat: (value) => (ON_CAT.includes(value) ? value : undefined),
    showTime: toBoolean,
    // The wall and the desk behind the cat
    wallColor: toColor,
    deskColor: toColor,
    timeFormat: (value) => (['12', '24'].includes(String(value)) ? String(value) : undefined),
    sleepTimeout: toLimitedInt(1, 60),
    brightness: toLimitedInt(0, 100),
    autoDimTimeout: toLimitedInt(0, 240),
    selectedStats: (value) => (Array.isArray(value)
        ? [...new Set(value)].filter((stat) => STAT_TYPES.includes(stat))
        : undefined)
};

/**
 * Keep only the valid settings that are actually present
 */
function normalizeDisplaySettings(raw) {
    const result = {};
    for (const [key, normalize] of Object.entries(NORMALIZERS)) {
        const value = normalize(raw?.[key]);
        if (value !== undefined) result[key] = value;
    }
    return result;
}

/**
 * Commands that bring the ESP32 in line with the given settings.
 * Selected stats are not included: they are sent together with their values.
 */
function toDeviceCommands(settings) {
    const onOff = (value) => (value ? 'ON' : 'OFF');
    const commands = [];
    if (settings.screenStyle !== undefined) commands.push(`SCREEN:${settings.screenStyle.toUpperCase()}`);
    if (settings.showWpm !== undefined) commands.push(`DISPLAY_WPM:${onOff(settings.showWpm)}`);
    if (settings.showTime !== undefined) commands.push(`DISPLAY_TIME:${onOff(settings.showTime)}`);
    if (settings.timeFormat !== undefined) commands.push(`TIME_FORMAT:${settings.timeFormat}`);
    if (settings.sleepTimeout !== undefined) commands.push(`SLEEP_TIMEOUT:${settings.sleepTimeout}`);
    if (settings.brightness !== undefined) commands.push(`BRIGHTNESS:${settings.brightness}%`);
    if (settings.autoDimTimeout !== undefined) {
        commands.push(`BRIGHTNESS_DIM_TIMEOUT:${settings.autoDimTimeout === 0 ? 'OFF' : settings.autoDimTimeout}`);
    }
    return commands;
}

/**
 * The line that gives the cat the user's own wall and desk, or null when neither was ever chosen.
 * Only cats that know own colours get it, so it is not among the commands above.
 */
function toRoomCommand(settings) {
    if (settings.wallColor === undefined && settings.deskColor === undefined) return null;
    const part = (color) => (color ? color.slice(1).toUpperCase() : '-');
    return `ROOM:${part(settings.wallColor)}:${part(settings.deskColor)}`;
}

module.exports = { STAT_TYPES, normalizeDisplaySettings, toDeviceCommands, toRoomCommand };
