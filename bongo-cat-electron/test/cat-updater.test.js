const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { CatUpdater, parseLine, REASONS } = require('../src/cat-updater');

const PROGRAM = Buffer.concat([Buffer.from([0xE9]), Buffer.alloc(5000, 7)]);

/** A folder as the installer leaves it, and a flasher that says what the test tells it to */
function setUp(t, { level = 9, lines = ['STATE connecting', 'RESULT ok'], code = 0, damage = false, damagedPart = null, withFlasher = true, writesBackup = true } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cat-updater-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, 'cat-update'), dataDir = path.join(root, 'data');
    fs.mkdirSync(path.join(dir, 'flasher'), { recursive: true });
    fs.mkdirSync(dataDir);
    fs.writeFileSync(path.join(dir, 'firmware.bin'), PROGRAM);
    const md5 = (data) => crypto.createHash('md5').update(data).digest('hex');
    const parts = {};
    for (const part of ['bootloader', 'partitions', 'otadata']) {
        const data = Buffer.from(`the ${part} of a cat`);
        fs.writeFileSync(path.join(dir, `${part}.bin`), part === damagedPart ? Buffer.from(`the ${part} of a dog`) : data);
        parts[part] = { size: data.length, md5: md5(data) };
    }
    fs.writeFileSync(path.join(dir, 'firmware.json'), JSON.stringify({ level, name: '1.28', size: PROGRAM.length, md5: md5(PROGRAM), parts }));
    if (damage) fs.writeFileSync(path.join(dir, 'firmware.bin'), Buffer.concat([PROGRAM.subarray(0, 100), Buffer.from([1]), PROGRAM.subarray(101)]));
    if (withFlasher) fs.writeFileSync(path.join(dir, 'flasher', 'cat-flasher.exe'), 'x');
    const calls = [];
    // A flasher that says "ASK prepare" waits for the answer on its input, as the real one does: after "yes" it
    // copies the whole memory and goes on, after anything else it leaves the cat alone
    const spawn = (file, args, options) => {
        const call = { file, args, options, answers: [] };
        calls.push(call);
        let answered = () => {};
        const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stdin: { write: (text) => { call.answers.push(text); answered(text); } } });
        const say = (said) => {
            // In pieces that do not end at line ends, as a pipe delivers them
            const text = said.map((line) => `${line}\r\n`).join('');
            for (let at = 0; at < text.length; at += 7) child.stdout.emit('data', Buffer.from(text.slice(at, at + 7)));
        };
        setImmediate(async () => {
            const asks = lines.indexOf('ASK prepare');
            if (asks < 0) {
                if (writesBackup) fs.writeFileSync(args[args.indexOf('--backup') + 1], 'old program');
                say(lines);
                child.emit('close', code);
                return;
            }
            const answer = new Promise((resolve) => { answered = resolve; });
            say(lines.slice(0, asks + 1));
            if (await answer !== 'yes\n') { say(['RESULT failed layout']); child.emit('close', 3); return; }
            if (writesBackup) fs.writeFileSync(args[args.indexOf('--full-backup') + 1], 'whole memory');
            say(lines.slice(asks + 1));
            child.emit('close', code);
        });
        return child;
    };
    let clock = new Date('2026-12-27T19:45:10Z');
    const updater = new CatUpdater({ dir, dataDir, spawn, now: () => { clock = new Date(clock.getTime() + 1000); return clock; } });
    return { updater, calls, dir, dataDir };
}

test('reads what the flasher says and nothing else', () => {
    assert.deepEqual(parseLine('STATE connecting'), { stage: 'connecting' });
    assert.deepEqual(parseLine('STATE boot\r'), { stage: 'boot' });
    assert.deepEqual(parseLine('STATE write 12 34'), { stage: 'write', done: 12, total: 34 });
    assert.deepEqual(parseLine('STATE backup 34 34'), { stage: 'backup', done: 34, total: 34 });
    assert.deepEqual(parseLine('STATE write 35 34'), { stage: 'write' });
    assert.deepEqual(parseLine('STATE write x 34'), { stage: 'write' });
    assert.deepEqual(parseLine('RESULT ok'), { result: 'ok' });
    assert.deepEqual(parseLine('ASK prepare'), { ask: 'prepare' });
    for (const line of ['ASK', 'ASK anything', 'ASK prepare now', 'ask prepare']) assert.equal(parseLine(line), null, line);
    for (const reason of REASONS) assert.deepEqual(parseLine(`RESULT failed ${reason}`), { result: 'failed', reason });
    assert.deepEqual(parseLine('RESULT failed something-new'), { result: 'failed', reason: 'unknown' });
    for (const line of ['', 'STATE', 'STATE dancing', 'Connecting....', 'RESULT', 'RESULT maybe', 'state write 1 2', null, undefined]) assert.equal(parseLine(line), null, String(line));
});

test('knows the program it brought and offers it only to a cat with an older one', (t) => {
    const { updater } = setUp(t, { level: 9 });
    assert.deepEqual(updater.bundled(), { level: 9, name: '1.28' });
    assert.equal(updater.isNewerThan(8), true);
    assert.equal(updater.isNewerThan(1), true);
    assert.equal(updater.isNewerThan(9), false);
    assert.equal(updater.isNewerThan(10), false); // A cat with a newer program than the app's is left alone
    for (const level of [undefined, null, 0, -1, '8', NaN, 8.5]) assert.equal(updater.isNewerThan(level), false, String(level));
});

test('without the program or the flasher there is nothing to offer', (t) => {
    const { updater } = setUp(t, { withFlasher: false });
    assert.equal(updater.bundled(), null);
    assert.equal(updater.isNewerThan(1), false);
    const empty = new CatUpdater({ dir: path.join(os.tmpdir(), 'no-such-folder-of-the-cat'), dataDir: os.tmpdir() });
    assert.equal(empty.bundled(), null);
});

test('runs the flasher on the cat\'s port, reports each step and keeps a copy of the old program', async (t) => {
    const lines = ['STATE connecting', 'Connecting....', 'STATE connected', 'STATE backup 1 2', 'STATE backup 2 2', 'STATE write 1 2', 'STATE write 2 2', 'STATE verify', 'RESULT ok'];
    const { updater, calls, dir, dataDir } = setUp(t, { lines });
    const states = [];
    const result = await updater.run({ port: 'COM4', onState: (state) => states.push(state) });
    assert.equal(result.success, true);
    assert.deepEqual(states, [{ stage: 'connecting' }, { stage: 'connected' }, { stage: 'backup', done: 1, total: 2 }, { stage: 'backup', done: 2, total: 2 },
        { stage: 'write', done: 1, total: 2 }, { stage: 'write', done: 2, total: 2 }, { stage: 'verify' }]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].file, path.join(dir, 'flasher', 'cat-flasher.exe'));
    assert.deepEqual(calls[0].args.slice(0, 4), ['--port', 'COM4', '--program', path.join(dir, 'firmware.bin')]);
    assert.equal(calls[0].args[4], '--backup');
    assert.match(path.basename(calls[0].args[5]), /^kot-2026-12-27-1945\d\d\.bin$/);
    assert.deepEqual(calls[0].args.slice(6), ['--log', path.join(dataDir, 'cat-update.log')]);
    assert.equal(calls[0].options.windowsHide, true);
    assert.deepEqual(calls[0].options.stdio, ['pipe', 'pipe', 'ignore']);
    assert.equal(result.backup, calls[0].args[5]);
    assert.equal(fs.readFileSync(result.backup, 'utf8'), 'old program');
    assert.equal(updater.running, false);
});

test('says why it failed, and whether the cat was touched', async (t) => {
    for (const reason of ['busy', 'silent', 'chip', 'layout', 'small', 'read']) {
        const { updater } = setUp(t, { lines: ['STATE connecting', 'STATE boot', `RESULT failed ${reason}`], code: 2, writesBackup: false });
        assert.deepEqual(await updater.run({ port: 'COM4' }), { success: false, reason }, reason);
    }
    const afterWriting = setUp(t, { lines: ['STATE connected', 'STATE write 3 34', 'RESULT failed write'], code: 7 });
    assert.equal((await afterWriting.updater.run({ port: 'COM4' })).reason, 'write');
    // A flasher that dies without a word: before writing nothing was changed, after it the cat may need its program again
    const diedEarly = setUp(t, { lines: ['STATE connecting'], code: 1, writesBackup: false });
    assert.deepEqual(await diedEarly.updater.run({ port: 'COM4' }), { success: false, reason: 'unknown' });
    const diedWriting = setUp(t, { lines: ['STATE connected', 'STATE write 3 34'], code: 1 });
    assert.equal((await diedWriting.updater.run({ port: 'COM4' })).reason, 'write');
    // "ok" from a flasher that then ends badly is not believed
    const odd = setUp(t, { lines: ['STATE write 34 34', 'RESULT ok'], code: 3 });
    assert.equal((await odd.updater.run({ port: 'COM4' })).success, false);
});

test('a damaged program file never reaches the flasher', async (t) => {
    const { updater, calls } = setUp(t, { damage: true });
    assert.deepEqual(await updater.run({ port: 'COM4' }), { success: false, reason: 'file' });
    assert.deepEqual(await updater.run({ port: 'COM4', onAskPrepare: () => true }), { success: false, reason: 'file' });
    assert.equal(calls.length, 0);
});

const FACTORY_CAT = ['STATE connecting', 'STATE connected', 'ASK prepare', 'STATE backup 1 1', 'STATE write 1 1', 'STATE verify', 'RESULT ok'];

test('a factory cat: the user is asked within the same run, and a yes prepares the cat', async (t) => {
    const { updater, calls, dir } = setUp(t, { lines: FACTORY_CAT });
    const states = [];
    let asked = 0;
    const result = await updater.run({ port: 'COM4', onState: (state) => states.push(state.stage), onAskPrepare: async () => { asked++; return true; } });
    assert.equal(result.success, true);
    assert.equal(asked, 1);
    assert.equal(calls.length, 1, 'one run of the flasher: connecting to a cat twice in a row is what fails');
    assert.deepEqual(calls[0].answers, ['yes\n']);
    assert.deepEqual(states, ['connecting', 'connected', 'backup', 'write', 'verify']);
    const { args } = calls[0];
    assert.deepEqual(args.slice(8, 15), ['--ask-prepare', '--bootloader', path.join(dir, 'bootloader.bin'), '--partitions', path.join(dir, 'partitions.bin'), '--otadata', path.join(dir, 'otadata.bin')]);
    assert.equal(args[15], '--full-backup');
    assert.match(path.basename(args[16]), /^kot-2026-12-27-1945\d\d-cala-pamiec\.bin$/);
    assert.equal(args.length, 17);
    assert.ok(!args.includes('--prepare'), 'never without asking');
    // The copy that was made is the one reported
    assert.equal(result.backup, args[16]);
    assert.equal(fs.readFileSync(result.backup, 'utf8'), 'whole memory');
});

test('a factory cat: a no, an error while asking or nobody to ask leaves the cat alone', async (t) => {
    for (const [name, onAskPrepare] of [['no', () => false], ['not exactly true', () => 'yes'], ['throws', () => { throw new Error('window gone'); }], ['rejects', () => Promise.reject(new Error('x'))]]) {
        const { updater, calls } = setUp(t, { lines: FACTORY_CAT });
        assert.deepEqual(await updater.run({ port: 'COM4', onAskPrepare }), { success: false, reason: 'layout' }, name);
        assert.deepEqual(calls[0].answers, ['no\n'], name);
    }
    // Nobody to ask: the flasher is not even given what it would need, so it cannot prepare anything
    const { updater, calls } = setUp(t, { lines: ['STATE connecting', 'STATE connected', 'RESULT failed layout'], code: 3, writesBackup: false });
    assert.deepEqual(await updater.run({ port: 'COM4' }), { success: false, reason: 'layout' });
    assert.ok(!calls[0].args.some((arg) => /prepare|bootloader|partitions|otadata|cala-pamiec/.test(arg)), calls[0].args);
});

test('a damaged part for a factory cat stops only the preparing, not an ordinary update', async (t) => {
    for (const part of ['bootloader', 'partitions', 'otadata']) {
        const { updater, calls } = setUp(t, { damagedPart: part });
        const result = await updater.run({ port: 'COM4', onAskPrepare: () => true });
        assert.equal(result.success, true, part);
        assert.ok(!calls[0].args.some((arg) => /prepare|bootloader|partitions|otadata/.test(arg)), part);
    }
});

test('does not start without a port, with an odd one, or twice at once', async (t) => {
    const { updater, calls } = setUp(t);
    for (const port of [undefined, '', 'COM4 --program x', 'COM4"', 7]) assert.equal((await updater.run({ port })).success, false, String(port));
    assert.equal(calls.length, 0);
    const first = updater.run({ port: 'COM4' });
    assert.equal(updater.running, true);
    assert.deepEqual(await updater.run({ port: 'COM4' }), { success: false, reason: 'running' });
    assert.equal((await first).success, true);
    assert.equal(calls.length, 1);
    assert.equal((await updater.run({ port: '/dev/ttyUSB0' })).success, true);
});

test('a flasher that cannot be started is reported, not thrown', async (t) => {
    const { updater } = setUp(t);
    updater.spawn = () => { throw new Error('blocked'); };
    assert.deepEqual(await updater.run({ port: 'COM4' }), { success: false, reason: 'missing' });
    updater.spawn = () => { const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter() }); setImmediate(() => child.emit('error', new Error('ENOENT'))); return child; };
    assert.deepEqual(await updater.run({ port: 'COM4' }), { success: false, reason: 'missing' });
    assert.equal(updater.running, false);
});

test('keeps the three newest copies of the cat\'s earlier programs, and leaves other files alone', async (t) => {
    const { updater, dataDir } = setUp(t);
    const folder = path.join(dataDir, 'cat-backups');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'moja-kopia.bin'), 'mine');
    for (let i = 0; i < 5; i++) assert.equal((await updater.run({ port: 'COM4' })).success, true);
    let files = fs.readdirSync(folder).sort();
    assert.equal(files.length, 4);
    assert.ok(files.includes('moja-kopia.bin'));
    assert.deepEqual(files.filter((name) => name.startsWith('kot-')), ['kot-2026-12-27-194513.bin', 'kot-2026-12-27-194514.bin', 'kot-2026-12-27-194515.bin']);
    // Copies of whole memories are counted apart: they are of other cats, and do not push the program copies out
    const factory = new CatUpdater({ dir: updater.dir, dataDir, spawn: setUp(t, { lines: FACTORY_CAT }).updater.spawn, now: updater.now });
    for (let i = 0; i < 4; i++) assert.equal((await factory.run({ port: 'COM4', onAskPrepare: () => true })).success, true);
    files = fs.readdirSync(folder).sort();
    assert.equal(files.filter((name) => name.endsWith('-cala-pamiec.bin')).length, 3);
    assert.equal(files.filter((name) => /^kot-[\d-]+\.bin$/.test(name)).length, 3);
    assert.ok(files.includes('moja-kopia.bin'));
});

test('the program packed for the installer is the one the project builds', () => {
    const folder = path.join(__dirname, '../build/cat-update');
    const about = JSON.parse(fs.readFileSync(path.join(folder, 'firmware.json'), 'utf8'));
    const sketch = fs.readFileSync(path.join(__dirname, '../../bongo_cat_V2.ino'), 'utf8');
    assert.equal(about.level, Number(/#define FIRMWARE_LEVEL (\d+)/.exec(sketch)[1]));
    const program = fs.readFileSync(path.join(folder, 'firmware.bin'));
    assert.equal(program[0], 0xE9);
    assert.equal(program.length, about.size);
    assert.equal(crypto.createHash('md5').update(program).digest('hex'), about.md5);
    assert.ok(program.length <= 0x300000, 'the program fits the part of the cat\'s memory kept for it');
    assert.ok(program.includes(Buffer.from('PET_COLOR_OK:')), 'it is the program with the dragon\'s colours');
    assert.ok(program.includes(Buffer.from('TYPING_OK')) && program.includes(Buffer.from('CHEER_OK')), 'and with the typing numbers and the cheering');
    assert.ok(program.includes(Buffer.from('ROOM_OK')), 'and with own colours of the wall and the desk');
    const real = new CatUpdater({ dir: folder, dataDir: os.tmpdir() });
    // The packed upload tool is not kept in the repository (flasher\\build.cmd makes it): without it the app has
    // nothing to offer, and that is all that can be checked about it here
    const hasFlasher = fs.existsSync(path.join(folder, 'flasher', 'cat-flasher.exe'));
    assert.deepEqual(real.bundled(), hasFlasher ? { level: about.level, name: about.name } : null);
    assert.equal(real.programIsWhole(), true);
    assert.equal(real.programIsWhole({ withParts: true }), true);
    // What a factory cat gets first: the author's start-up part and a division with room for the program
    for (const part of ['bootloader', 'partitions', 'otadata']) {
        assert.ok(fs.readFileSync(path.join(folder, `${part}.bin`)).equals(fs.readFileSync(path.join(__dirname, '../flasher/parts', `${part}.bin`))), part);
    }
    const table = fs.readFileSync(path.join(folder, 'partitions.bin'));
    const rooms = [];
    for (let at = 0; table.readUInt16LE(at) === 0x50AA; at += 32) rooms.push({ kind: table[at + 2], start: table.readUInt32LE(at + 4), size: table.readUInt32LE(at + 8) });
    const forProgram = rooms.find(({ kind, start }) => kind === 0 && start === 0x10000);
    assert.ok(forProgram && forProgram.size >= program.length, 'the new division has room for the program');
    assert.ok(rooms.every(({ start, size }) => start + size <= 0x400000), 'and fits a memory of 4 MB');
    assert.equal(fs.readFileSync(path.join(folder, 'bootloader.bin'))[0], 0xE9);
    assert.ok(fs.statSync(path.join(folder, 'bootloader.bin')).size <= 0x7000, 'the start-up part ends before the division');
    assert.equal(fs.statSync(path.join(folder, 'otadata.bin')).size, 0x2000);
    // The installer takes the folder along, outside the packed app, where a program can be started from
    const { build } = require('../package.json');
    assert.ok(build.win.extraResources.some(({ from, to }) => from === 'build/cat-update' && to === 'cat-update'));
});

test('every script of the window can be read by the browser', () => {
    // A slip of syntax in one of them leaves the whole window dead, and no other test would notice
    const vm = require('vm');
    const folder = path.join(__dirname, '../renderer');
    for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.js'))) {
        assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(folder, file), 'utf8'), { filename: file }), file);
    }
    for (const file of ['../main.js', '../preload.js']) assert.doesNotThrow(() => new vm.Script(`(function () {${fs.readFileSync(path.join(__dirname, file), 'utf8')}\n})`, { filename: file }), file);
});

test('a board that says nothing is not called a cat with an older program, and the program can be written to it', () => {
    const fs = require('fs'), path = require('path');
    const window = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8'), page = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');
    const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8'), flasher = fs.readFileSync(path.join(__dirname, '../flasher/cat_flasher.py'), 'utf8');
    // After a writing that failed the app connects again by itself, and that goes through also when the board is silent
    assert.match(main, /setTimeout\(\(\) => autoConnector\.connect\(path_\)/);
    assert.match(window, /const isSilent = \(\{ connected, firmware \}\) => connected === true && !\(firmware > 0\);/);
    assert.match(window, /\$\('connectionTitle'\)\.textContent = isSilent\(status\) \? 'Kot nie odpowiada' : 'Kot jest podłączony';/);
    assert.match(window, /const canUpdate = catUpdate\.available && connected === true && \(silent \|\| \(firmware > 0 && firmware < catUpdate\.level\)\);/);
    assert.match(window, /\$\('oldCatTitle'\)\.textContent = silent \? 'Ten kot nie odpowiada\.' : 'Ten kot ma starszy program\.';/);
    assert.match(window, /\$\('updateCat'\)\.textContent = silent \? 'Wgraj program' : 'Zaktualizuj kota';/);
    assert.match(page, /<b id="oldCatTitle">/);
    // The settings offer it also while the app keeps trying to wake the board
    assert.match(window, /const port = connection\.port \|\| \$\('port'\)\.value;/);
    assert.match(window, /\$\('reinstallCat'\)\.disabled = !port \|\| isNewer;/);
    assert.match(window, /updatePort = connection\.port \|\| \$\('port'\)\.value;/);
    // The flasher goes on at a low speed after the first block that does not match, and back if that does not help
    assert.match(flasher, /FAST = 460800/);
    assert.match(flasher, /SLOW = 115200/);
    assert.match(flasher, /esp\.change_baud\(SLOW\)/);
    assert.match(flasher, /the low speed did not help: back to/);
});
