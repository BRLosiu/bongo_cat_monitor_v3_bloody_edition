const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const SystemMonitor = require('../src/system-monitor');

const sensors = (values) => ({ latest: () => ({ cpuTemperature: null, gpuUsage: null, gpuTemperature: null, ...values }) });

test('reports everything the cat can show', async () => {
    const emitter = new EventEmitter();
    const reported = [];
    emitter.on('enhanced-stats', (stats) => reported.push(stats));
    const monitor = new SystemMonitor(emitter, sensors({ cpuTemperature: 66.6, gpuUsage: 12, gpuTemperature: 56 }));
    await monitor.updateSystemStats();
    const [stats] = reported;
    assert.equal(stats.cpu.temperature, 66.6);
    assert.deepEqual(stats.gpu, { usage: 12, temperature: 56 });
    assert.ok(stats.cpu.usage >= 0 && stats.cpu.usage <= 100);
    assert.ok(stats.memory.usage > 0 && stats.memory.usage < 100);
});

test('missing sensors do not take the other stats down', async () => {
    const stats = await new SystemMonitor(new EventEmitter(), sensors({})).updateSystemStats();
    assert.equal(stats.cpu.temperature, null);
    assert.ok(stats.memory.usage > 0);
});

test('a slow reading is not started twice and the interval can be changed', async () => {
    const monitor = new SystemMonitor(new EventEmitter(), sensors({}));
    let running = 0;
    let most = 0;
    monitor.collect = async () => {
        most = Math.max(most, ++running);
        await new Promise((resolve) => setTimeout(resolve, 60));
        running--;
        return {};
    };
    await monitor.startMonitoring(10);
    await monitor.updateInterval(15);
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(monitor.isActive(), true);
    monitor.stopMonitoring();
    assert.equal(monitor.isActive(), false);
    assert.equal(most, 1);
});
