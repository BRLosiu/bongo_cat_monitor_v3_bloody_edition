const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { KeyListener, keyName, KEY_NAMES } = require('../src/key-listener');
const KeyboardMonitor = require('../src/keyboard-monitor');

/** Stands in for the library: a hook that can be started, stopped and made to refuse */
function fakeHook({ refuses = false } = {}) {
    return Object.assign(new EventEmitter(), {
        starts: 0, stops: 0,
        start() { if (refuses) throw new Error('the system refused the hook'); this.starts++; },
        stop() { this.stops++; }
    });
}
const code = (name) => Number(Object.keys(KEY_NAMES).find((key) => KEY_NAMES[key] === name));

test('keys are named by their numbers; a key without a name of its own still has one', () => {
    assert.equal(keyName(0x001E), 'A');
    assert.equal(keyName(0x000E), 'BACKSPACE');
    assert.equal(keyName(0x0E53), 'DELETE');
    assert.equal(keyName(0xEE53), 'DELETE', 'Del of the number pad takes text back as well');
    assert.equal(keyName(0x0E38), 'RIGHT ALT');
    assert.equal(keyName(0x0027), 'KEY 39', 'the semicolon has no name here, but it is a key like any other');
    assert.notEqual(keyName(0x0027), keyName(0x0028), 'two unnamed keys are two different keys');
});

test('the listener starts the hook, hands keys on as DOWN and UP, and lets go of everything when ended', () => {
    const hook = fakeHook(); const heard = [];
    const listener = new KeyListener(() => hook);
    listener.addListener((key) => heard.push(`${key.name} ${key.state}`));
    assert.equal(hook.starts, 1);
    hook.emit('keydown', { keycode: code('K') }); hook.emit('keyup', { keycode: code('K') });
    hook.emit('keydown', { keycode: code('BACKSPACE') });
    assert.deepEqual(heard, ['K DOWN', 'K UP', 'BACKSPACE DOWN']);
    listener.kill();
    assert.equal(hook.stops, 1);
    assert.equal(hook.listenerCount('keydown') + hook.listenerCount('keyup'), 0);
    hook.emit('keydown', { keycode: code('K') });
    assert.equal(heard.length, 3, 'nothing is heard after the end');
    listener.kill();
    assert.equal(hook.stops, 1, 'ending twice stops the hook once');
});

test('a hook that the system refuses is an error at once, with nothing left behind', () => {
    const hook = fakeHook({ refuses: true });
    assert.throws(() => new KeyListener(() => hook), /refused/);
    assert.equal(hook.listenerCount('keydown') + hook.listenerCount('keyup'), 0);
    assert.equal(hook.stops, 0, 'a hook that never started is not stopped');
    assert.throws(() => new KeyListener(() => { throw new Error('Cannot find module'); }), /Cannot find module/);
});

test('through the real listener the cat counts letters, not keys held with others, and knows taking text back', async () => {
    const hook = fakeHook(); const emitter = new EventEmitter(); const counted = [];
    emitter.on('key-counted', (key) => counted.push(key.isCorrection));
    const monitor = new KeyboardMonitor(emitter, { createListener: () => new KeyListener(() => hook) });
    assert.deepEqual(await monitor.startMonitoring(), { success: true });
    const press = (name) => { hook.emit('keydown', { keycode: code(name) }); hook.emit('keyup', { keycode: code(name) }); };
    press('K'); press('O'); press('T');
    // Alt Gr on a Polish keyboard arrives as left Ctrl with right Alt: "ą" is one key, not three
    hook.emit('keydown', { keycode: code('LEFT CTRL') }); hook.emit('keydown', { keycode: code('RIGHT ALT') });
    press('A');
    hook.emit('keyup', { keycode: code('RIGHT ALT') }); hook.emit('keyup', { keycode: code('LEFT CTRL') });
    press('LEFT SHIFT'); press('CAPS LOCK');
    press('BACKSPACE');
    hook.emit('keydown', { keycode: 0x0027 }); hook.emit('keyup', { keycode: 0x0027 }); // A key without a name of its own
    assert.deepEqual(counted, [false, false, false, false, true, false]);
    await monitor.stopMonitoring();
    assert.equal(hook.stops, 1, 'stopping the monitor lets go of the system hook');
});
