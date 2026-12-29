const test = require('node:test');
const assert = require('node:assert/strict');
const ProcessorDriver = require('../src/processor-driver');

const withRun = (answer, calls = []) => new ProcessorDriver({
    installer: 'C:/app/PawnIO/PawnIO_setup.exe', exists: () => true,
    run: (file, args, options, done) => { calls.push([file, args]); setImmediate(() => done(answer())); }
});
const failed = (code, message = 'Command failed') => Object.assign(new Error(message), { code });

test('installing runs the driver\'s own installer, once, and tells that it went well', async () => {
    const calls = []; const driver = withRun(() => null, calls);
    const [first, second] = await Promise.all([driver.install(), driver.install()]);
    assert.deepEqual(first, { ok: true, restart: false });
    assert.equal(second, first);
    assert.deepEqual(calls, [['C:/app/PawnIO/PawnIO_setup.exe', ['-install']]], 'two clicks are one installation');
    await driver.install();
    assert.equal(calls.length, 2, 'afterwards it can be run again');
});

test('an installer that asks for a restart of the computer is a success with that word', async () => {
    assert.deepEqual(await withRun(() => failed(3010)).install(), { ok: true, restart: true });
});

test('a failure is told with the installer\'s code; missing rights are told apart', async () => {
    assert.deepEqual(await withRun(() => failed(5)).install(), { ok: false, reason: 'failed', code: 5 });
    assert.deepEqual(await withRun(() => failed('EACCES')).install(), { ok: false, reason: 'rights' });
    assert.deepEqual(await withRun(() => failed('UNKNOWN', 'spawn UNKNOWN')).install(), { ok: false, reason: 'rights' });
    const throws = new ProcessorDriver({ installer: 'x', exists: () => true, run: () => { throw failed('EACCES', 'spawn EACCES'); } });
    assert.deepEqual(await throws.install(), { ok: false, reason: 'rights' });
});

test('without the installer beside the app nothing is run', async () => {
    let ran = false;
    const driver = new ProcessorDriver({ installer: 'C:/nowhere/PawnIO_setup.exe', exists: () => false, run: () => { ran = true; } });
    assert.equal(driver.available(), false);
    assert.deepEqual(await driver.install(), { ok: false, reason: 'missing' });
    assert.equal(ran, false);
});
