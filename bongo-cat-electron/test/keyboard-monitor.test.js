const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const KeyboardMonitor = require('../src/keyboard-monitor');

function createMonitor() {
    const emitter = new EventEmitter();
    const monitor = new KeyboardMonitor(emitter);
    const taps = [];
    emitter.on('animation-frame', (frame) => {
        if (frame.action === 'single_tap') taps.push(frame.frame);
    });
    return { monitor, taps };
}

function play(monitor, events) {
    let now = Date.now();
    for (const [name, state, wait = 20] of events) {
        monitor.handleKeyEvent({ name, state }, now);
        now += wait;
    }
}

test('counts every letter when keys overlap during fast typing', () => {
    const { monitor, taps } = createMonitor();
    const letters = [...'THEQUICKBROWN'];
    const events = [];
    letters.forEach((letter, index) => {
        events.push([letter, 'DOWN']);
        if (index > 0) events.push([letters[index - 1], 'UP']);
    });
    play(monitor, events);
    assert.equal(taps.length, 13);
    assert.equal(monitor.currentSession.totalKeystrokes, 13);
});

test('counts keys pressed while another key is held', () => {
    const { monitor, taps } = createMonitor();
    const events = [['W', 'DOWN']];
    for (let i = 0; i < 5; i++) events.push(['SPACE', 'DOWN'], ['SPACE', 'UP']);
    play(monitor, events);
    assert.equal(taps.length, 6);
});

test('counts digits, navigation and function keys', () => {
    const { monitor, taps } = createMonitor();
    const names = [...'12345', 'NUMPAD 7', 'TAB', 'DELETE', 'F5', 'UP ARROW', 'ESCAPE'];
    play(monitor, names.flatMap((name) => [[name, 'DOWN'], [name, 'UP']]));
    assert.equal(taps.length, names.length);
});

test('counts a double letter typed quickly as two presses', () => {
    const { monitor, taps } = createMonitor();
    play(monitor, [['L', 'DOWN'], ['L', 'UP'], ['L', 'DOWN'], ['L', 'UP']]);
    assert.equal(taps.length, 2);
});

test('counts a held key once even though the system repeats it', () => {
    const { monitor, taps } = createMonitor();
    const events = [['A', 'DOWN', 1000]];
    for (let i = 0; i < 100; i++) events.push(['A', 'DOWN', 33]);
    play(monitor, events);
    assert.equal(taps.length, 1);
});

test('counts a key again when its release was never reported', () => {
    const { monitor, taps } = createMonitor();
    play(monitor, [['L', 'DOWN', 5000], ['L', 'DOWN'], ['L', 'UP']]);
    assert.equal(taps.length, 2);
});

test('ignores modifiers on their own, mouse buttons and unknown keys', () => {
    const { monitor, taps } = createMonitor();
    const names = ['LEFT SHIFT', 'RIGHT ALT', 'LEFT CTRL', 'LEFT META', 'CAPS LOCK',
        'MOUSE LEFT', 'MOUSE RIGHT', 'MOUSE MIDDLE', 'MOUSE X1', '', undefined];
    play(monitor, names.flatMap((name) => [[name, 'DOWN'], [name, 'UP']]));
    assert.equal(taps.length, 0);
});

test('counts a letter typed together with a modifier once', () => {
    const { monitor, taps } = createMonitor();
    play(monitor, [['RIGHT ALT', 'DOWN'], ['A', 'DOWN'], ['A', 'UP'], ['RIGHT ALT', 'UP']]);
    assert.equal(taps.length, 1);
});

test('does not keep the names of typed keys', () => {
    const { monitor } = createMonitor();
    play(monitor, [['P', 'DOWN'], ['P', 'UP']]);
    assert.deepEqual(Object.keys(monitor.keystrokes[0]), ['timestamp']);
});

test('the number of pressed keys grows from the start of the app and survives a restart of the listener', () => {
    const { monitor } = createMonitor();
    let reported;
    monitor.eventEmitter.on('typing-stats', (stats) => { reported = stats.keysPressed; });
    const press = (name) => [[name, 'DOWN'], [name, 'UP']];
    play(monitor, [...press('A'), ...press('LEFT SHIFT'), ...press('MOUSE LEFT'), ...press('SPACE'), ...press('RETURN')]);
    assert.equal(reported, 3); // Shift on its own and the mouse do not count
    play(monitor, [['W', 'DOWN'], ['W', 'DOWN'], ['W', 'DOWN'], ['W', 'UP']]);
    assert.equal(reported, 4); // Holding a key is one press
    monitor.resetSession();
    play(monitor, press('B'));
    assert.equal(reported, 5);
});

test('listening that cannot start is told to the user instead of a cat that silently never taps', async () => {
    const emitter = new EventEmitter(); const said = []; let fails = true;
    emitter.on('keyboard-permission-required', (status) => said.push(status));
    const monitor = new KeyboardMonitor(emitter, { createListener: () => { if (fails) throw new Error('Cannot find module uiohook-napi.node'); return { addListener() {}, kill() {} }; } });
    assert.deepEqual(await monitor.startMonitoring(), { success: false, reason: 'listener-failed' });
    assert.equal(monitor.isMonitoring, false);
    assert.equal(said.at(-1).reason, 'listener-failed');
    assert.notEqual(said.at(-1).state, 'ready', 'a failed start is not followed by "all is well"');
    // "Check again" while it still fails keeps saying so; once it works the notice goes
    assert.deepEqual(await monitor.retryMonitoring(), { success: false, reason: 'listener-failed' });
    assert.equal(said.at(-1).reason, 'listener-failed');
    fails = false;
    assert.deepEqual(await monitor.retryMonitoring(), { success: true });
    assert.equal(said.at(-1).state, 'ready');
    assert.equal(monitor.isMonitoring, true);
    await monitor.stopMonitoring();
});
