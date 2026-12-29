const test = require('node:test');
const assert = require('node:assert/strict');
const { AutoConnector, findRememberedPort } = require('../src/auto-connect');

const cat = { path: 'COM24', vendorId: '1A86', productId: '7523', serialNumber: '5&2e6d7b0&0&3' };
const bluetooth = { path: 'COM5', vendorId: '', productId: '', serialNumber: '' };

test('finds the remembered device on its usual port', () => {
    assert.equal(findRememberedPort([bluetooth, cat], cat), cat);
});

test('finds the device by port name alone when that is all older versions saved', () => {
    assert.equal(findRememberedPort([bluetooth, cat], { path: 'COM24' }), cat);
});

test('finds the same device after it moved to another port', () => {
    const moved = { ...cat, path: 'COM7', vendorId: '1a86', serialNumber: '5&aaaa&0&1' };
    assert.equal(findRememberedPort([bluetooth, moved], cat), moved);
});

test('prefers the exact serial number when two similar devices are present', () => {
    const other = { ...cat, path: 'COM8', serialNumber: 'other' };
    const moved = { ...cat, path: 'COM7' };
    assert.equal(findRememberedPort([other, moved], cat), moved);
});

test('does not guess between two similar devices', () => {
    const a = { ...cat, path: 'COM8', serialNumber: 'a' };
    const b = { ...cat, path: 'COM9', serialNumber: 'b' };
    assert.equal(findRememberedPort([a, b], cat), null);
});

test('rejects a different device that took over the old port name', () => {
    const phone = { path: 'COM24', vendorId: '18D1', productId: '4EE7', serialNumber: 'x' };
    assert.equal(findRememberedPort([phone], cat), null);
});

test('finds nothing when no device was ever used', () => {
    assert.equal(findRememberedPort([cat], { path: '' }), null);
});

function createHarness({ ports = [cat], remembered = cat } = {}) {
    const state = { silent: new Set(), current: null, ports, remembered, connected: false, attempts: [], announced: [], fail: false, gate: null };
    const serial = {
        getAvailablePorts: async () => state.ports,
        getConnectionStatus: () => ({ isConnected: state.connected, port: state.current }),
        connectToDevice: async (path, { requireResponse } = {}) => {
            state.attempts.push(path);
            if (state.gate) await state.gate;
            if (state.fail) throw new Error('busy');
            const responsive = !state.silent.has(path);
            if (requireResponse && !responsive) throw Object.assign(new Error('silent'), { code: 'NO_RESPONSE' });
            state.connected = true;
            state.current = path;
            return { success: true, port: path, responsive };
        },
        disconnect: async () => { state.connected = false; return { success: true }; }
    };
    const connector = new AutoConnector({
        serial,
        getRemembered: () => state.remembered,
        remember: (port) => { state.remembered = port; },
        onConnecting: (path) => state.announced.push(path)
    });
    return { state, connector };
}

test('connects on its own and reconnects after the cable was pulled', async () => {
    const { state, connector } = createHarness();
    await connector.tick();
    assert.deepEqual(state.attempts, ['COM24']);
    await connector.tick();
    assert.equal(state.attempts.length, 1);

    state.connected = false;
    state.ports = [];
    for (let i = 0; i < 10; i++) await connector.tick();
    assert.equal(state.attempts.length, 1);

    state.ports = [{ ...cat, path: 'COM7' }];
    await connector.tick();
    assert.deepEqual(state.attempts, ['COM24', 'COM7']);
    assert.equal(state.remembered.path, 'COM7');
});

test('keeps trying after a failed attempt', async () => {
    const { state, connector } = createHarness();
    state.fail = true;
    for (let i = 0; i < 5; i++) await connector.tick();
    assert.equal(state.attempts.length, 5);
    state.fail = false;
    await connector.tick();
    assert.equal(state.connected, true);
});

test('stays disconnected after the user disconnects, until they connect again', async () => {
    const { state, connector } = createHarness();
    await connector.tick();
    await connector.disconnect();
    await connector.tick();
    assert.equal(state.connected, false);
    assert.equal(state.attempts.length, 1);

    await connector.connect('COM24');
    state.connected = false;
    await connector.tick();
    assert.equal(state.attempts.length, 3);
});

test('never runs two attempts at once', async () => {
    const { state, connector } = createHarness({ ports: [cat, { ...bluetooth }] });
    let open;
    state.gate = new Promise((resolve) => { open = resolve; });
    const automatic = connector.tick();
    await connector.tick();
    await new Promise(setImmediate);
    assert.equal(state.attempts.length, 1);

    const manual = connector.connect('COM5');
    await new Promise(setImmediate);
    assert.equal(state.attempts.length, 1);
    open();
    await Promise.all([automatic, manual]);
    assert.deepEqual(state.attempts, ['COM24', 'COM5']);
    assert.equal(state.remembered.path, 'COM5');
});

test('a manual failure is reported and does not forget the known device', async () => {
    const { state, connector } = createHarness();
    state.fail = true;
    await assert.rejects(connector.connect('COM5'), /busy/);
    assert.equal(state.remembered.path, 'COM24');
});

test('does not take another gadget with the same USB chip for the cat', async () => {
    const gadget = { ...cat, path: 'COM8', serialNumber: 'gadget' };
    const { state, connector } = createHarness({ ports: [gadget] });
    state.silent.add('COM8');
    for (let i = 0; i < 5; i++) await connector.tick();
    assert.equal(state.connected, false);
    assert.equal(state.remembered.path, 'COM24');
    // Opening a port restarts many gadgets, so it is asked only once
    assert.deepEqual(state.attempts, ['COM8']);

    state.ports = [gadget, cat];
    await connector.tick();
    assert.deepEqual(state.attempts, ['COM8', 'COM24']);
});

test('asks a silent gadget again after it was plugged in anew', async () => {
    const moved = { ...cat, path: 'COM8', serialNumber: 'other socket' };
    const { state, connector } = createHarness({ ports: [moved] });
    state.silent.add('COM8');
    await connector.tick();
    state.ports = [];
    await connector.tick();
    state.ports = [moved];
    state.silent.clear();
    await connector.tick();
    assert.equal(state.connected, true);
    assert.equal(state.remembered.path, 'COM8');
});

test('keeps asking the remembered device itself when it is silent', async () => {
    const { state, connector } = createHarness();
    state.silent.add('COM24');
    for (let i = 0; i < 3; i++) await connector.tick();
    assert.equal(state.attempts.length, 3);
});

test('a device picked by hand that never answers is used but not remembered', async () => {
    const { state, connector } = createHarness({ ports: [cat, bluetooth] });
    state.silent.add('COM5');
    await connector.connect('COM5');
    assert.equal(state.connected, true);
    assert.equal(state.remembered.path, 'COM24');
});

test('clicking Connect while already connecting there does not connect twice', async () => {
    const { state, connector } = createHarness();
    const automatic = connector.tick();
    const manual = connector.connect('COM24');
    await automatic;
    assert.equal((await manual).success, true);
    assert.deepEqual(state.attempts, ['COM24']);
});

test('does not touch any port before a device was chosen once', async () => {
    const { state, connector } = createHarness({ remembered: { path: '' } });
    await connector.tick();
    assert.deepEqual(state.attempts, []);
});
