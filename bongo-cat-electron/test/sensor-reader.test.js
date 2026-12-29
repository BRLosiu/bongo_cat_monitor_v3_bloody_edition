const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const SensorReader = require('../src/sensor-reader');

const NOTHING = { cpuTemperature: null, gpuUsage: null, gpuTemperature: null };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createReader(options = {}) {
    const children = [];
    const reader = new SensorReader({
        libraryDir: 'C:/library', retryMs: 20, silenceMs: 60, ...options,
        spawnProcess: () => {
            const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
            child.kill = () => child.emit('exit', null);
            children.push(child);
            return child;
        }
    });
    reader.start();
    return { reader, children };
}

test('understands readings that arrive in pieces', () => {
    const { reader, children } = createReader();
    children[0].stdout.emit('data', '{"cpuTemperature":61.5,"gpuUs');
    assert.deepEqual(reader.latest(), NOTHING);
    children[0].stdout.emit('data', 'age":7,"gpuTemperature":null}\r\nnonsense\r\n');
    assert.deepEqual(reader.latest(), { cpuTemperature: 61.5, gpuUsage: 7, gpuTemperature: null });
    reader.stop();
});

test('starts again after a failure and does not show frozen values meanwhile', async () => {
    const { reader, children } = createReader();
    children[0].stdout.emit('data', '{"cpuTemperature":50}\n');
    children[0].emit('exit', 1);
    assert.deepEqual(reader.latest(), NOTHING);
    await wait(40);
    assert.equal(children.length, 2);
    children[1].stdout.emit('data', '{"cpuTemperature":52}\n');
    assert.equal(reader.latest().cpuTemperature, 52);
    reader.stop();
});

test('starts again when the readings stop coming', async () => {
    const { reader, children } = createReader();
    await wait(130);
    assert.ok(children.length >= 2);
    reader.stop();
});

test('stays off after being stopped', async () => {
    const { reader, children } = createReader();
    reader.stop();
    await wait(60);
    assert.equal(children.length, 1);
});

test('Windows runs the real script', { skip: process.platform !== 'win32' }, async () => {
    const reader = new SensorReader({ libraryDir: path.join(__dirname, 'no-library-here') });
    const received = new Promise((resolve) => { reader.receive = resolve; });
    reader.start();
    const readings = JSON.parse(await received);
    reader.stop();
    assert.deepEqual(Object.keys(readings).sort(), Object.keys(NOTHING).sort());
});

test('keeps the word that the processor driver is missing, so the app can say what to install', () => {
    const { reader, children } = createReader();
    reader.start();
    children[0].stdout.emit('data', '{"cpuTemperature":null,"gpuUsage":7,"gpuTemperature":50,"processorDriverMissing":true}\n');
    assert.equal(reader.latest().processorDriverMissing, true);
    assert.equal(reader.latest().cpuTemperature, null);
    children[0].stdout.emit('data', '{"cpuTemperature":61,"gpuUsage":7,"gpuTemperature":50}\n');
    assert.equal(reader.latest().processorDriverMissing, undefined, 'the word goes away with the next reading');
    reader.stop();
});

// The library is not kept in the repository; where it has been put into build/, it must load in the PowerShell that
// Windows brings (5.1) and must not bring the WinRing0 driver of its older versions (CVE-2020-14979)
const libraryDir = path.join(__dirname, '../build/LibreHardwareMonitor');
const hasLibrary = process.platform === 'win32' && require('fs').existsSync(path.join(libraryDir, 'LibreHardwareMonitorLib.dll'));

test('the sensor library in build/ loads in the real script', { skip: !hasLibrary }, async () => {
    const warnings = []; const warn = console.warn; console.warn = (...words) => warnings.push(words.join(' '));
    try {
        const reader = new SensorReader({ libraryDir });
        const received = new Promise((resolve) => { reader.receive = resolve; });
        reader.start();
        const readings = JSON.parse(await received);
        reader.stop();
        for (const key of Object.keys(NOTHING)) assert.ok(key in readings, key);
        assert.deepEqual(warnings.filter((text) => /not available|failed/i.test(text)), []);
    } finally { console.warn = warn; }
});

test('the sensor library in build/ no longer carries the WinRing0 driver', { skip: !hasLibrary }, () => {
    const library = require('fs').readFileSync(path.join(libraryDir, 'LibreHardwareMonitorLib.dll'));
    assert.equal(library.includes('WinRing0'), false);
    assert.equal(library.includes(Buffer.from('WinRing0', 'utf16le')), false);
    assert.ok(library.includes('PawnIo'), 'it speaks to the PawnIO driver instead');
});
