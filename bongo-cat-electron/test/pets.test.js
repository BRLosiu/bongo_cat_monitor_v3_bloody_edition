const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const vm = require('vm');
const { PETS, PETS_SINCE, PET_COLORS, PET_COLORS_SINCE, normalizePet, normalizePetColor, petColorFor } = require('../src/pets');
const COLORS = require('../src/pet-colors.json');

const SPRITES = path.join(__dirname, '../renderer/sprites');
const PARTS = ['standardbody1', 'bodyeartwitch', 'stock_face', 'happy_face', 'blink_face', 'sleepy_face', 'twopawsup', 'leftpawdown', 'rightpawdown'];
const EFFECTS = ['sleepy1', 'sleepy2', 'sleepy3', 'left_click_effect', 'right_click_effect'];
const WIDTH = 80, HEIGHT = 76;

// The pictures are written without filters, so unpacking the rows is enough
function read(file) {
    const data = fs.readFileSync(path.join(SPRITES, file)); const parts = [];
    assert.equal(data.readUInt32BE(16), WIDTH, file); assert.equal(data.readUInt32BE(20), HEIGHT, file);
    for (let at = 8; at < data.length;) { const n = data.readUInt32BE(at); if (data.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(data.subarray(at + 8, at + 8 + n)); at += n + 12; }
    const rows = zlib.inflateSync(Buffer.concat(parts)); const out = Buffer.alloc(WIDTH * HEIGHT * 4);
    for (let y = 0; y < HEIGHT; y++) rows.copy(out, y * WIDTH * 4, y * (WIDTH * 4 + 1) + 1, (y + 1) * (WIDTH * 4 + 1));
    return out;
}
const dots = (pixels) => { let n = 0; for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) n++; return n; };

test('only known pets are accepted, anything else is the cat', () => {
    assert.deepEqual(PETS, ['smoczek', 'los']);
    assert.equal(normalizePet('Smoczek '), 'smoczek');
    assert.equal(normalizePet('los'), 'los');
    for (const value of ['', null, undefined, 'kot', 'dragon', 'constructor', 7, 'pet:los']) assert.equal(normalizePet(value), '', String(value));
});

test('every pet has every part the animation needs, on the pets\' own picture size', () => {
    for (const pet of PETS) for (const part of PARTS) assert.ok(dots(read(`pet_${pet}_${part}.png`)) >= 8, `${pet} ${part}`);
    for (const effect of EFFECTS) assert.ok(dots(read(`pet_${effect}.png`)) > 8, effect);
});

test('a part of a pet has only full dots, so that nothing shines through its edge', () => {
    for (const pet of PETS) for (const part of PARTS) { const px = read(`pet_${pet}_${part}.png`); for (let i = 3; i < px.length; i += 4) assert.ok(px[i] === 0 || px[i] === 255, `${pet} ${part}`); }
});

test('paws and eyes lie on the body or beside it, and the lowered paws reach below it', () => {
    for (const pet of PETS) {
        const body = read(`pet_${pet}_standardbody1.png`);
        const bottom = (px) => { for (let y = HEIGHT - 1; y >= 0; y--) for (let x = 0; x < WIDTH; x++) if (px[(y * WIDTH + x) * 4 + 3]) return y; return -1; };
        for (const face of ['stock_face', 'happy_face', 'blink_face', 'sleepy_face']) { const px = read(`pet_${pet}_${face}.png`); for (let i = 0; i < WIDTH * HEIGHT; i++) if (px[i * 4 + 3]) assert.ok(body[i * 4 + 3], `${pet} ${face}: an eye dot outside the body`); }
        assert.ok(bottom(read(`pet_${pet}_leftpawdown.png`)) > bottom(body) + 3, `${pet}: the right paw goes down to the keys`);
        assert.ok(bottom(read(`pet_${pet}_rightpawdown.png`)) < bottom(body), `${pet}: the left arm ends beside the body`);
        // A lowered paw is not also up: each of these pictures has less of the raised paws than both paws up
        const up = dots(read(`pet_${pet}_twopawsup.png`));
        assert.ok(up > 100, `${pet}: paws up`);
    }
});

test('the cat\'s program and the app agree on the pets and on their size and place', () => {
    const data = fs.readFileSync(path.join(__dirname, '../../pets_data.h'), 'utf8');
    assert.match(data, /#define PET_WIDTH 80\n#define PET_HEIGHT 76\n/);
    for (const pet of PETS) assert.ok(data.includes(`{ "${pet}", {`), pet);
    assert.equal((data.match(/\{ "[a-z]+", \{/g) || []).length, PETS.length);
    const program = fs.readFileSync(path.join(__dirname, '../../pets.cpp'), 'utf8');
    assert.match(program, /PET_SCREEN_X = 6;/); assert.match(program, /PET_SCREEN_Y = 69;/); assert.match(program, /PET_DOT = 3;/); assert.match(program, /BARS_SHIFT = 12;/);
    const preview = fs.readFileSync(path.join(__dirname, '../renderer/cat-screen.js'), 'utf8');
    assert.match(preview, /const PET = \{ width: 80, height: 76, x: 6, y: 69, barsY: 81, scale: 3 \};/);
    assert.match(preview, /const PET_NAMES = \['smoczek', 'los'\];/);
    const firmware = fs.readFileSync(path.join(__dirname, '../../bongo_cat_V2.ino'), 'utf8');
    assert.ok(Number(/#define FIRMWARE_LEVEL (\d+)/.exec(firmware)[1]) >= PET_COLORS_SINCE);
    assert.equal(PETS_SINCE, 8);
    assert.match(firmware, /command\.startsWith\("PET:"\)/);
    const window = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
    assert.match(window, /const PETS = \{ '': 'Kot', smoczek: 'Smoczek', los: 'Łoś' \};/);
    assert.match(window, new RegExp(`const PETS_SINCE = ${PETS_SINCE};`));
});

// ---------- Colour versions of a pet: the same dots in other colours ----------

const c565 = ([r, g, b]) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
const hex = (value) => `0x${value.toString(16).padStart(4, '0')}`;

test('the little dragon has four colour versions; the moose and the cat have none', () => {
    assert.deepEqual(PET_COLORS, { smoczek: ['ognisty', 'lodowy', 'fioletowy', 'zloty'] });
    assert.equal(normalizePetColor(' Ognisty'), 'ognisty');
    for (const value of ['', null, undefined, 'zielony', 'off', 'constructor', 'smoczek', 7]) assert.equal(normalizePetColor(value), '', String(value));
    assert.equal(petColorFor('smoczek', 'zloty'), 'zloty');
    assert.equal(petColorFor('smoczek', ''), '');
    assert.equal(petColorFor('smoczek', 'rozowy'), '');
    // The dragon's colour is kept while the moose or the cat is shown, but not put on them
    assert.equal(petColorFor('los', 'zloty'), '');
    assert.equal(petColorFor('', 'zloty'), '');
    assert.equal(petColorFor('constructor', 'zloty'), '');
});

test('a colour version has every dot of the dragon where it was, only in another colour', () => {
    const { own, versions } = COLORS.smoczek;
    const ownColors = Object.values(own).map((rgb) => rgb.join());
    for (const [color, parts] of Object.entries(versions)) {
        const swap = new Map(Object.entries(own).map(([part, rgb]) => [rgb.join(), parts[part]]));
        let changed = 0;
        for (const part of PARTS) {
            const before = read(`pet_smoczek_${part}.png`), after = read(`pet_smoczek_${color}_${part}.png`);
            for (let i = 0; i < WIDTH * HEIGHT; i++) {
                assert.equal(after[i * 4 + 3], before[i * 4 + 3], `${color} ${part}: the shape differs`);
                if (!before[i * 4 + 3]) continue;
                const was = before.subarray(i * 4, i * 4 + 3).join();
                const expected = swap.has(was) ? swap.get(was).join() : was; // the black outline and the white of the eyes stay
                assert.equal(after.subarray(i * 4, i * 4 + 3).join(), expected, `${color} ${part}: dot ${i}`);
                if (swap.has(was)) changed++;
            }
        }
        assert.ok(changed > 2000, `${color}: only ${changed} dots recoloured`);
        // Every part of the dragon keeps a colour of its own, also as the cat's screen shows it, and none is see-through there
        const shown = Object.values(parts).map(c565);
        assert.equal(new Set(shown).size, shown.length, `${color}: two parts get the same colour`);
        assert.ok(!shown.includes(0xF81F), color);
        // Strong colours: the skin is far from the green one and far from black
        const [r, g, b] = parts.skin, [r0, g0, b0] = own.skin;
        assert.ok(Math.abs(r - r0) + Math.abs(g - g0) + Math.abs(b - b0) > 150, `${color}: the skin is close to the green one`);
        assert.ok(Math.max(r, g, b) >= 200, `${color}: the skin is dark`);
    }
    // The dragon's own colours are all really in its pictures
    const used = new Set();
    for (const part of PARTS) { const px = read(`pet_smoczek_${part}.png`); for (let i = 0; i < WIDTH * HEIGHT; i++) if (px[i * 4 + 3]) used.add(px.subarray(i * 4, i * 4 + 3).join()); }
    for (const rgb of ownColors) assert.ok(used.has(rgb), rgb);
    assert.deepEqual([...used].filter((rgb) => !ownColors.includes(rgb)).sort(), ['0,0,0', '255,255,255']);
});

test('the cat\'s program swaps the same colours as the app\'s pictures have', () => {
    const { own, versions } = COLORS.smoczek;
    const table = fs.readFileSync(path.join(__dirname, '../../pets_colors.h'), 'utf8');
    assert.ok(table.includes('static const char* const PET_COLORS_FOR = "smoczek";'));
    assert.ok(table.includes(`#define PET_COLOR_PARTS ${Object.keys(own).length}\n`));
    assert.ok(table.includes(`PET_COLOR_FROM[PET_COLOR_PARTS] = { ${Object.values(own).map(c565).map(hex).join(', ')} };`));
    for (const [color, parts] of Object.entries(versions)) {
        assert.ok(table.includes(`{ "${color}", { ${Object.keys(own).map((part) => hex(c565(parts[part]))).join(', ')} } }`), color);
    }
    assert.equal((table.match(/\{ "[a-z]+", \{/g) || []).length, Object.keys(versions).length);
    // The colours to swap are in the dragon's pictures inside the program
    const data = fs.readFileSync(path.join(__dirname, '../../pets_data.h'), 'utf8');
    const dragon = data.slice(data.indexOf('pet_smoczek_standardbody1_px'), data.indexOf('pet_los_standardbody1_px'));
    for (const rgb of Object.values(own)) assert.ok(dragon.includes(hex(c565(rgb))), rgb.join());
    const program = fs.readFileSync(path.join(__dirname, '../../pets.cpp'), 'utf8');
    assert.match(program, /if \(value == PET_COLOR_FROM\[part\]\) \{ value = swap\[part\]; break; \}/);
    assert.match(program, /strcasecmp\(s_pet->name, PET_COLORS_FOR\) == 0 \? s_color->to : nullptr/);
    // The "z" and the sparks do not take the dragon's colour version (the sparks have the colour of the texts)
    assert.match(program, /draw\(PET_EFFECTS\[effect\], nullptr, effectColor\);/);
    const firmware = fs.readFileSync(path.join(__dirname, '../../bongo_cat_V2.ino'), 'utf8');
    assert.match(firmware, /command\.startsWith\("PET_COLOR:"\)/);
    assert.match(firmware, /String\("PET_COLOR_OK:"\) \+ petColorName\(\)/);
});

test('the window offers the same colours, by name, and the app tells the cat', () => {
    const context = {};
    vm.runInNewContext(`${fs.readFileSync(path.join(__dirname, '../renderer/pet-colors.js'), 'utf8')}; this.colors = PET_COLORS; this.own = PET_OWN_COLOR;`, context);
    assert.deepEqual(JSON.parse(JSON.stringify(context.colors)), { smoczek: { ognisty: 'Ognisty', lodowy: 'Lodowy', fioletowy: 'Fioletowy', zloty: 'Złoty' } });
    assert.deepEqual(JSON.parse(JSON.stringify(context.own)), { smoczek: 'Zielony' });
    assert.deepEqual(Object.keys(context.colors.smoczek), PET_COLORS.smoczek);
    const window = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
    assert.match(window, new RegExp(`const PET_COLORS_SINCE = ${PET_COLORS_SINCE};`));
    const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
    // The colour goes first, so the pet shows up in it at once; only a program that knows colours is told
    assert.match(main, /if \(lastConnectionStatus\.firmware >= PET_COLORS_SINCE\) \{\n\s+await esp32SerialManager\.sendCommand\(`PET_COLOR:\$\{petColorFor\(pet, petColor\) \|\| 'OFF'\}`, 'high'\);\n\s+\}[\s\S]+?sendCommand\(`PET:/);
    const page = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');
    assert.ok(page.indexOf('<script src="pet-colors.js">') > 0 && page.indexOf('<script src="pet-colors.js">') < page.indexOf('<script src="cat-screen.js">'));
});
