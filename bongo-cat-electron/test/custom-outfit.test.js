const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { toBoardPixels, toCommands, crc32, PIXEL_BYTES } = require('../src/custom-outfit');
const { OutfitStore, MAX_OUTFITS } = require('../src/outfit-store');

/** One colour depth of an outfit that is built into the board's program */
function builtIn(name, start) {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'Elements', `${name}.c`), 'utf8');
    const from = source.indexOf(start);
    return Buffer.from(source.slice(from, source.indexOf('#endif', from)).replace(/\/\*.*?\*\//g, '').match(/0x[0-9a-f]{2}/gi).map(Number));
}

test('pixels are converted the way the built-in outfits are stored', () => {
    const deep = builtIn('wizard', '#if LV_COLOR_DEPTH == 32'); // Blue, green, red, opacity
    const expected = builtIn('wizard', '#if LV_COLOR_DEPTH == 16 && LV_COLOR_16_SWAP != 0');
    const rgba = Buffer.alloc(PIXEL_BYTES);
    for (let i = 0; i < rgba.length; i += 4) rgba.set([deep[i + 2], deep[i + 1], deep[i], deep[i + 3]], i);
    const pixels = toBoardPixels(rgba);
    assert.equal(pixels.length, expected.length);
    for (let i = 0; i < pixels.length; i += 3) {
        assert.equal(pixels[i + 2], expected[i + 2]);
        if (!expected[i + 2]) continue; // The colour of an invisible pixel does not matter
        const color = (bytes) => bytes.readUInt16BE(i);
        // The author's converter rounds, this one cuts off: at most one step in a channel
        assert.ok(Math.abs((color(pixels) >> 11) - (color(expected) >> 11)) <= 1);
        assert.ok(Math.abs(((color(pixels) >> 5) & 63) - ((color(expected) >> 5) & 63)) <= 1);
        assert.ok(Math.abs((color(pixels) & 31) - (color(expected) & 31)) <= 1);
    }
});

test('the board gets every row and a checksum of all of them', () => {
    const rgba = Buffer.from(Array.from({ length: PIXEL_BYTES }, (_, i) => (i * 7) & 255));
    const commands = toCommands(rgba);
    assert.equal(commands.length, 66);
    assert.equal(commands[0], 'OUTFIT_BEGIN');
    const rows = commands.slice(1, -1).map((command, index) => {
        assert.ok(command.startsWith(`OUTFIT:${index}:`) && command.length < 4096);
        return Buffer.from(command.split(':')[2], 'base64');
    });
    assert.equal(commands.at(-1), `OUTFIT_END:${crc32(Buffer.concat(rows)).toString(16)}`);
    assert.equal(crc32(Buffer.from('123456789')).toString(16), 'cbf43926'); // The standard check value
});

test('a picture of another size is refused', () => {
    assert.throws(() => toCommands(Buffer.alloc(100)));
});

test('own outfits are kept, renamed, found and removed', () => {
    const data = {};
    const store = new OutfitStore({ get: (key, fallback) => data[key] ?? fallback, set: (key, value) => { data[key] = value; } });
    const pixels = Buffer.alloc(PIXEL_BYTES, 9).toString('base64');
    const first = store.save({ name: '  Pirat  ', pixels });
    const second = store.save({ name: '', pixels });
    assert.equal(first.name, 'Pirat');
    assert.equal(second.name, 'Własny strój');
    assert.equal(store.find(`custom:${first.id}`).name, 'Pirat');
    store.save({ id: first.id, name: 'Kapitan', pixels });
    assert.deepEqual(store.list().map(({ name }) => name), ['Kapitan', 'Własny strój']);
    store.remove(first.id);
    assert.equal(store.find(`custom:${first.id}`), null);
    assert.equal(store.find('wizard'), null);
    assert.throws(() => store.save({ name: 'zły', pixels: 'AAAA' }));
    for (let i = store.list().length; i < MAX_OUTFITS; i++) store.save({ pixels });
    assert.throws(() => store.save({ pixels }));
});
