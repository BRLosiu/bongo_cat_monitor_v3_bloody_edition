const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { SerialPortMock } = require('serialport');
const ESP32SerialManager = require('../src/serial');

const PATH = 'COM24';

function createManager({ answersPing = true, firmware = 2 } = {}) {
    SerialPortMock.binding.reset();
    SerialPortMock.binding.createPort(PATH, { echo: false, record: true, vendorId: '1A86', productId: '7523' });

    const emitter = new EventEmitter();
    const changes = [];
    emitter.on('connection-change', (change) => changes.push(change));

    // Stands in for the cat: answers PING the way the firmware does
    class CatPort extends SerialPortMock {
        write(data, ...rest) {
            const callback = rest.find((arg) => typeof arg === 'function');
            const result = super.write(data, callback);
            if (answersPing && data === 'PING\n') setImmediate(() => this.port?.emitData('PONG\n'));
            if (firmware >= 3 && data === 'FIRMWARE?\n') setImmediate(() => this.port?.emitData(`FIRMWARE:${firmware}\n`));
            if (firmware >= 2 && data === 'BRIGHTNESS?\n') setImmediate(() => this.port?.emitData('💡 Brightness: 100% (255/255)\n'));
            return result;
        }
    }

    const manager = new ESP32SerialManager(emitter, CatPort);
    manager.sleep = () => new Promise(setImmediate);
    manager.lowPriorityInterval = 0;
    manager.highPriorityInterval = 0;
    return { manager, changes };
}

const sentLines = (manager) => manager.port.port.recording.toString().trim().split('\n');
const unplug = (manager) => {
    const { port } = manager;
    port.close(undefined, Object.assign(new Error('unplugged'), { disconnected: true }));
};

test('lists the USB identity needed to recognise the device', async () => {
    const { manager } = createManager();
    const [port] = await manager.getAvailablePorts();
    assert.ok(port.serialNumber);
    assert.equal(port.vendorId, '1A86');
});

test('connects, syncs the clock and reports the connection', async () => {
    const { manager, changes } = createManager();
    await manager.connectToDevice(PATH);
    assert.deepEqual(changes, [{ connected: true, port: PATH, firmware: 2 }]);
    assert.ok(sentLines(manager).some((line) => /^TIME:\d\d:\d\d$/.test(line)));
    await manager.disconnect();
});

test('recognises a cat with the older board program', async () => {
    const { manager, changes } = createManager({ firmware: 1 });
    await manager.connectToDevice(PATH);
    assert.deepEqual(changes, [{ connected: true, port: PATH, firmware: 1 }]);
    await manager.disconnect();
});

test('recognises a cat that knows bars and own outfits', async () => {
    const { manager, changes } = createManager({ firmware: 3 });
    await manager.connectToDevice(PATH);
    assert.equal(changes[0].firmware, 3);
    await manager.disconnect();
});

test('reports a pulled cable once and rejects commands that were waiting', async () => {
    const { manager, changes } = createManager();
    await manager.connectToDevice(PATH);
    manager.lowPriorityInterval = 60_000;
    manager.lastLowPriorityTime = Date.now();
    const waiting = manager.sendCommand('SAVE_SETTINGS');
    unplug(manager);
    await assert.rejects(waiting);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(changes.map((change) => change.connected), [true, false]);
    assert.equal(manager.getConnectionStatus().isConnected, false);
});

test('fails instead of hanging when the cable is pulled while connecting', async () => {
    const { manager, changes } = createManager({ answersPing: false });
    let pulled = false;
    manager.sleep = async () => {
        if (!pulled) {
            pulled = true;
            unplug(manager);
            SerialPortMock.binding.reset();
        }
        await new Promise(setImmediate);
    };
    await assert.rejects(manager.connectToDevice(PATH), /Connection failed/);
    assert.equal(changes.at(-1).connected, false);
    assert.equal(manager.getConnectionStatus().isConnected, false);
});

test('an automatic connection to a device that never answers fails and frees the port', async () => {
    const { manager, changes } = createManager({ answersPing: false });
    await assert.rejects(manager.connectToDevice(PATH, { requireResponse: true }), { code: 'NO_RESPONSE' });
    assert.equal(changes.some((change) => change.connected), false);
    assert.equal(manager.getConnectionStatus().isConnected, false);
});

test('can connect again after a failure', async () => {
    const { manager, changes } = createManager();
    await assert.rejects(manager.connectToDevice('COM99'));
    await manager.connectToDevice(PATH);
    assert.equal(changes.at(-1).connected, true);
    await manager.disconnect();
});

test('a replaced stats command still settles, so its sender does not wait forever', async () => {
    const { manager } = createManager();
    await manager.connectToDevice(PATH);
    manager.lowPriorityInterval = 200;
    manager.lastLowPriorityTime = Date.now();
    await Promise.all([manager.sendCommand('STATS_DATA:1,2'), manager.sendCommand('STATS_DATA:3,4')]);
    assert.equal(sentLines(manager).filter((line) => line.startsWith('STATS_DATA')).join(), 'STATS_DATA:3,4');
    await manager.disconnect();
});

test('sendQuietly does not throw when nothing is connected', async () => {
    const { manager } = createManager();
    await manager.sendQuietly('WPM:10');
});

test('a cat with the factory program that is still starting when first asked is asked again, not given up on', async () => {
    // The factory program talks at 115200 and needs a moment after the port is opened (which restarts the cat)
    // before it hears anything. One question asked too early used to be the only one, and the cat seemed dead to the app.
    SerialPortMock.binding.reset();
    SerialPortMock.binding.createPort(PATH, { echo: false, record: true, vendorId: '1A86', productId: '7523' });
    const emitter = new EventEmitter();
    const changes = [];
    emitter.on('connection-change', (change) => changes.push(change));
    const opened = [];
    class SlowFactoryCat extends SerialPortMock {
        constructor(options, ...rest) {
            super(options, ...rest);
            this.speed = options.baudRate;
            this.readyAt = Date.now() + 900;
            opened.push(options.baudRate);
        }

        write(data, ...rest) {
            const callback = rest.find((arg) => typeof arg === 'function');
            const result = super.write(data, callback);
            if (this.speed === 115200 && Date.now() >= this.readyAt && data === 'PING\n') setImmediate(() => this.port?.emitData('PONG\n'));
            return result;
        }
    }
    const manager = new ESP32SerialManager(emitter, SlowFactoryCat);
    manager.sleep = () => new Promise(setImmediate);
    manager.lowPriorityInterval = 0;
    manager.highPriorityInterval = 0;

    const result = await manager.connectToDevice(PATH, { requireResponse: true });
    assert.equal(result.responsive, true);
    assert.deepEqual(opened, [921600, 115200]);
    assert.equal(manager.currentBaudRate, 115200);
    assert.deepEqual(changes.at(-1), { connected: true, port: PATH, firmware: 1 });
    await manager.disconnect();
});
