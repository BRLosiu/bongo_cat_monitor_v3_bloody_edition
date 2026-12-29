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
