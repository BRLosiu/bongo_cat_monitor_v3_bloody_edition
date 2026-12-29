const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const { findExtraOutfit, findRedrawnOutfit, EXTRA_IDS, REDRAWN_IDS, DARK_FURS, DARK_IDS } = require('../src/extra-outfits');

// Besides what the author of the cat's program drew, the app offers outfits drawn on a template of the cat.
// They are taken from their pictures dot for dot. The older drawings in scripts/ stay an archive.

const TEMPLATE = ['pirat', 'detektyw', 'kapelusz', 'rycerz', 'wedrowiec', 'wiking', 'strazak', 'kucharz', 'krol', 'kroliczek', 'okulary'];
const WITH_DARK_VERSION = ['pirat', 'kroliczek', 'okulary'];
const AUTHORS = ['basebal_hat', 'wizard', 'wizard2', 'gentelman', 'katana', 'band', 'berserk', 'kratos', 'luffy', 'mario_hat', 'naruto_headband'];
const SIZE = 64;

/** A 64x64 PNG without filters, as the project writes them */
function readPicture(file) {
    const png = fs.readFileSync(file);
    const parts = [];
    for (let at = 8; at < png.length;) {
        const length = png.readUInt32BE(at);
        if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + length));
        at += length + 12;
    }
    const rows = zlib.inflateSync(Buffer.concat(parts));
    const pixels = Buffer.alloc(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) rows.copy(pixels, y * SIZE * 4, y * (SIZE * 4 + 1) + 1, (y + 1) * (SIZE * 4 + 1));
    return pixels;
}
const source = (name) => readPicture(path.join(__dirname, '../scripts/template-outfits', `${name}.png`));
const sent = (element, fur) => Buffer.from(findExtraOutfit(element, fur).pixels, 'base64');

test('the outfits from the template are offered, and nothing else', () => {
    assert.deepEqual(EXTRA_IDS, TEMPLATE);
    assert.deepEqual(REDRAWN_IDS, []);
    for (const element of ['extra:korona', 'extra:astronauta', 'extra:', 'extra:constructor', 'extra:pirat_dark', 'custom:pirat', 'pirat', '', null, undefined, 7]) {
        assert.equal(findExtraOutfit(element), null, String(element));
    }
});

test('the cat gets each outfit exactly as its picture has it', () => {
    for (const id of TEMPLATE) {
        const pixels = sent(`extra:${id}`);
        assert.equal(pixels.length, SIZE * SIZE * 4, id);
        assert.ok(pixels.equals(source(id)), id);
    }
});

test('an outfit is whole dots only and stays on the part of the cat that the screen shows', () => {
    for (const id of TEMPLATE) {
        const pixels = sent(`extra:${id}`);
        let dots = 0;
        for (let i = 0; i < SIZE * SIZE; i++) {
            const alpha = pixels[i * 4 + 3];
            assert.ok(alpha === 0 || alpha === 255, `${id}: a half see-through dot`);
            if (!alpha) continue;
            dots++;
            assert.ok(i % SIZE <= 58, `${id}: a dot in column ${i % SIZE}, which the screen cuts off`);
        }
        assert.ok(dots > 100, `${id}: only ${dots} dots`);
    }
});

test('on the black furs a black part of an outfit gets a colour that shows', () => {
    assert.deepEqual(DARK_FURS, ['cyber', 'demon']);
    assert.deepEqual(DARK_IDS, WITH_DARK_VERSION);
    for (const id of TEMPLATE) {
        const plain = sent(`extra:${id}`);
        for (const fur of ['stock', 'siamese', undefined, 'dragon']) assert.ok(sent(`extra:${id}`, fur).equals(plain), `${id} on ${fur}`);
        for (const fur of DARK_FURS) {
            const dark = sent(`extra:${id}`, fur);
            if (!WITH_DARK_VERSION.includes(id)) { assert.ok(dark.equals(plain), `${id} on ${fur}`); continue; }
            assert.ok(dark.equals(source(`${id}_dark`)), `${id} on ${fur}`);
            let recoloured = 0;
            for (let i = 0; i < SIZE * SIZE; i++) {
                // The same shape; only black dots change, and they become clearly lighter
                assert.equal(dark[i * 4 + 3], plain[i * 4 + 3], `${id}: the shape differs at dot ${i}`);
                if (dark.subarray(i * 4, i * 4 + 3).equals(plain.subarray(i * 4, i * 4 + 3))) continue;
                assert.ok(plain[i * 4] + plain[i * 4 + 1] + plain[i * 4 + 2] < 150, `${id}: a dot that was not black changed`);
                assert.ok(dark[i * 4] + dark[i * 4 + 1] + dark[i * 4 + 2] > 200, `${id}: a black dot stayed nearly black`);
                recoloured++;
            }
            assert.ok(recoloured > 20, `${id}: only ${recoloured} dots recoloured`);
        }
    }
});

test('the author\'s outfits are drawn by the board itself, not sent as pictures', () => {
    for (const name of [...AUTHORS, 'constructor', '', null]) {
        assert.equal(findRedrawnOutfit(name), null, String(name));
    }
});

test('the window has a name and a picture for every outfit', () => {
    const context = {};
    vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '../renderer/extra-outfits.js'), 'utf8')}; this.names = EXTRA_OUTFITS; this.redrawn = REDRAWN_OUTFITS; this.dark = DARK_OUTFITS;`, context);
    assert.deepEqual(Object.keys(context.names), TEMPLATE.map((id) => `extra:${id}`));
    assert.deepEqual({ ...context.names }, {
        'extra:pirat': 'Pirat', 'extra:detektyw': 'Detektyw', 'extra:kapelusz': 'Poszukiwacz przygód', 'extra:rycerz': 'Rycerz',
        'extra:wedrowiec': 'Wędrowiec', 'extra:wiking': 'Wiking', 'extra:strazak': 'Strażak', 'extra:kucharz': 'Kucharz',
        'extra:krol': 'Król', 'extra:kroliczek': 'Króliczek', 'extra:okulary': 'Okulary'
    });
    assert.deepEqual([...context.redrawn], []);
    assert.deepEqual([...context.dark.furs], ['cyber', 'demon']);
    assert.deepEqual([...context.dark.outfits], WITH_DARK_VERSION.map((id) => `extra:${id}`));
    const sprites = fs.readdirSync(path.join(__dirname, '../renderer/sprites'));
    assert.deepEqual(sprites.filter((file) => /^(extra|redrawn)_/.test(file)).sort(),
        [...TEMPLATE.map((id) => `extra_${id}.png`), ...WITH_DARK_VERSION.map((id) => `extra_${id}_dark.png`)].sort());
    for (const id of TEMPLATE) assert.ok(readPicture(path.join(__dirname, '../renderer/sprites', `extra_${id}.png`)).equals(source(id)), id);
    for (const id of WITH_DARK_VERSION) assert.ok(readPicture(path.join(__dirname, '../renderer/sprites', `extra_${id}_dark.png`)).equals(source(`${id}_dark`)), id);
    for (const name of AUTHORS) assert.ok(sprites.includes(`${name}.png`), name);
});

test('the preview and the tiles show the version for black furs where the cat gets it', () => {
    const preview = fs.readFileSync(path.join(__dirname, '../renderer/cat-screen.js'), 'utf8');
    // drawSprites looks for "<fur>_<name>" first, so the dark picture only has to be loaded under that name
    assert.match(preview, /const own = SPRITES\[`\$\{fur\}_\$\{name\}`\] \? `\$\{fur\}_\$\{name\}` : name;/);
    assert.match(preview, /DARK_OUTFITS\.outfits\.flatMap\(\(name\) => DARK_OUTFITS\.furs\.map\(\(fur\) => \[`\$\{fur\}_\$\{name\}`, `\$\{name\.replace\(':', '_'\)\}_dark`\]\)\)/);
    const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
    assert.match(main, /findExtraOutfit\(name, fur\)/);
});

test('the window offers the author\'s four furs', () => {
    const app = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
    assert.match(app, /const FURS = \{ stock: 'Biały', siamese: 'Syjamski', cyber: 'Cyber', demon: 'Demon' \};/);
    const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
    assert.match(main, /const SKINS = \['stock', 'siamese', 'cyber', 'demon'\];/);
});
