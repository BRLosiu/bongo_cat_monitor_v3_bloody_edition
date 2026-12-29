const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeDisplaySettings, toDeviceCommands, toRoomCommand } = require('../src/display-settings');

test('keeps valid settings, including numbers that the form sends as text', () => {
    assert.deepEqual(normalizeDisplaySettings({
        showWpm: false, showTime: true, timeFormat: '24', sleepTimeout: '15',
        brightness: 70, autoDimTimeout: 0, selectedStats: ['gpu', 'cpu_temp']
    }), {
        showWpm: false, showTime: true, timeFormat: '24', sleepTimeout: 15,
        brightness: 70, autoDimTimeout: 0, selectedStats: ['gpu', 'cpu_temp']
    });
});

test('limits numbers to what the cat accepts', () => {
    assert.deepEqual(
        normalizeDisplaySettings({ sleepTimeout: 0, brightness: 150, autoDimTimeout: 999 }),
        { sleepTimeout: 1, brightness: 100, autoDimTimeout: 240 });
    assert.deepEqual(normalizeDisplaySettings({ sleepTimeout: 500 }), { sleepTimeout: 60 });
});

test('leaves out missing and broken values', () => {
    assert.deepEqual(normalizeDisplaySettings({
        showWpm: 'yes', timeFormat: '13', sleepTimeout: '', brightness: NaN, autoDimTimeout: null, selectedStats: 'cpu'
    }), {});
    assert.deepEqual(normalizeDisplaySettings(null), {});
});

test('drops unknown and repeated stats but keeps an intentionally empty choice', () => {
    assert.deepEqual(normalizeDisplaySettings({ selectedStats: ['cpu', 'evil\nRESET_SETTINGS', 'cpu', 'memory'] }),
        { selectedStats: ['cpu', 'memory'] });
    assert.deepEqual(normalizeDisplaySettings({ selectedStats: [] }), { selectedStats: [] });
});

test('builds the commands the firmware understands', () => {
    assert.deepEqual(toDeviceCommands({
        showWpm: false, showTime: true, timeFormat: '24', sleepTimeout: 15, brightness: 70, autoDimTimeout: 0
    }), [
        'DISPLAY_WPM:OFF', 'DISPLAY_TIME:ON', 'TIME_FORMAT:24', 'SLEEP_TIMEOUT:15',
        'BRIGHTNESS:70%', 'BRIGHTNESS_DIM_TIMEOUT:OFF'
    ]);
    assert.deepEqual(toDeviceCommands({ autoDimTimeout: 5 }), ['BRIGHTNESS_DIM_TIMEOUT:5']);
});

test('the screen style is one of the two known ones', () => {
    assert.deepEqual(toDeviceCommands(normalizeDisplaySettings({ screenStyle: 'dark' })), ['SCREEN:DARK']);
    assert.deepEqual(toDeviceCommands(normalizeDisplaySettings({ screenStyle: 'light' })), ['SCREEN:LIGHT']);
    for (const wrong of ['evil\nRESET_SETTINGS', 'constructor', '__proto__', null, 5]) {
        assert.deepEqual(normalizeDisplaySettings({ screenStyle: wrong }), {}, String(wrong));
    }
});

test('the choice saved by versions 1.4 and 1.5 is kept', () => {
    assert.deepEqual(normalizeDisplaySettings({ screenStyle: 'bars' }), { screenStyle: 'dark' });
    assert.deepEqual(normalizeDisplaySettings({ screenStyle: 'classic' }), { screenStyle: 'light' });
});

test('sends nothing for settings nobody has saved', () => {
    assert.deepEqual(toDeviceCommands({}), []);
});

test('the count of pressed keys and the uptime, which older versions offered as rows, are gone', () => {
    // The keys of the day are now one of the typing numbers beside the clock
    assert.deepEqual(normalizeDisplaySettings({ selectedStats: ['uptime', 'cpu', 'keys'] }), { selectedStats: ['cpu'] });
    assert.deepEqual(normalizeDisplaySettings({ selectedStats: ['keys'] }), { selectedStats: [] });
    const window = require('fs').readFileSync(require('path').join(__dirname, '../renderer/app.js'), 'utf8');
    assert.ok(!window.includes('Wciśnięte klawisze'));
});

test('own colours of the wall and the desk: a colour, or nothing for the theme\'s', () => {
    assert.deepEqual(normalizeDisplaySettings({ wallColor: '#0D5A5A', deskColor: '' }), { wallColor: '#0d5a5a', deskColor: '' });
    for (const color of ['red', '#12', '#12345g', '0d5a5a', '#0d5a5a00', null, 7, ['#000000'], '#000000\nRESET_SETTINGS']) {
        assert.deepEqual(normalizeDisplaySettings({ wallColor: color, deskColor: color }), {}, String(color));
    }
    // The cat is told both at once; "-" stands for the theme's own
    assert.equal(toRoomCommand({ wallColor: '#0d5a5a', deskColor: '#6b4423' }), 'ROOM:0D5A5A:6B4423');
    assert.equal(toRoomCommand({ wallColor: '', deskColor: '#ffffff' }), 'ROOM:-:FFFFFF');
    assert.equal(toRoomCommand({ wallColor: '#17131a' }), 'ROOM:17131A:-');
    assert.equal(toRoomCommand({ wallColor: '', deskColor: '' }), 'ROOM:-:-');
    // Nobody ever chose: nothing is sent, and the switches' commands do not carry it either
    assert.equal(toRoomCommand({}), null);
    assert.equal(toRoomCommand({ showWpm: true }), null);
    assert.deepEqual(toDeviceCommands({ wallColor: '#0d5a5a', deskColor: '' }), []);
});

test('the app, the window and the cat\'s program agree on the colours of the room', () => {
    const fs = require('fs'), path = require('path');
    const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
    const firmware = read('../../bongo_cat_V2.ino'), main = read('../main.js'), window = read('../renderer/app.js'), preview = read('../renderer/cat-screen.js');
    const since = Number(/const ROOM_SINCE = (\d+);/.exec(main)[1]);
    assert.equal(since, 11);
    assert.ok(Number(/#define FIRMWARE_LEVEL (\d+)/.exec(firmware)[1]) >= since);
    assert.equal(Number(/const ROOM_SINCE = (\d+);/.exec(window)[1]), since);
    assert.match(firmware, /command\.startsWith\("ROOM:"\)/);
    assert.match(main, /if \(room && lastConnectionStatus\.firmware >= ROOM_SINCE\) await esp32SerialManager\.sendCommand\(room, 'high'\);/);
    // The preview paints the room as that cat would: one with an older program keeps the theme's
    assert.match(preview, /withRoom\(BARS_THEMES\[this\.theme\], this\.roomKnown \? this\.wall : '', this\.roomKnown \? this\.desk : ''\)/);
    assert.match(window, /roomKnown: !\(connection\.connected === true && connection\.firmware < ROOM_SINCE\)/);
    // The cat's own picture has the room painted in behind it, so it is drawn anew
    assert.match(firmware, /barsScreenSetRoom\(wall, desk\);\s+force_render = true;/);
});
