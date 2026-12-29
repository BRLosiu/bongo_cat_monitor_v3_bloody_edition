const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { CARD, SIZE, PATCH, COLUMNS, ROWS, TOP, BEHIND_PAWS, cardPixels } = require('../src/color-card');
const { toBoardPixels } = require('../src/custom-outfit');
const { BARS_THEMES, ROOM_COLORS } = require('../renderer/bars-layout');

function sprite(name) {
    const png = fs.readFileSync(path.join(__dirname, '../renderer/sprites', `${name}.png`));
    const parts = [];
    for (let at = 8; at < png.length;) { const n = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + n)); at += n + 12; }
    const rows = zlib.inflateSync(Buffer.concat(parts));
    const out = Buffer.alloc(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) rows.copy(out, y * SIZE * 4, y * (SIZE * 4 + 1) + 1, (y + 1) * (SIZE * 4 + 1));
    return out;
}

test('the card is a grid of patches that all lie on the part of the cat\'s picture the screen shows', () => {
    assert.equal(CARD.length, ROWS);
    for (const row of CARD) assert.equal(row.length, COLUMNS);
    assert.ok(COLUMNS * PATCH <= 59, 'columns 59 and up are cut off by the screen');
    // With bars above it the cat's picture starts 94 px down the 320 px screen, at 4 px a dot: rows 57 and up are cut off,
    // and the bars, 118 px high, lie over its first six rows
    assert.ok(TOP + ROWS * PATCH <= Math.floor((320 - 94) / 4), 'the last rows are cut off by the screen');
    assert.ok(TOP >= Math.ceil((118 - 94) / 4), 'the bars lie over the first rows');
    const pixels = cardPixels();
    assert.equal(pixels.length, SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) assert.equal(pixels[(y * SIZE + x) * 4 + 3], x < COLUMNS * PATCH && y >= TOP && y < TOP + ROWS * PATCH ? 255 : 0, `${x},${y}`);
    // Every patch is one flat colour, exactly the one in the list
    CARD.forEach((row, r) => row.forEach((color, c) => {
        const expected = (color || BEHIND_PAWS).slice(1);
        for (const [dx, dy] of [[0, 0], [PATCH - 1, 0], [0, PATCH - 1], [PATCH - 1, PATCH - 1], [3, 4]]) {
            const at = ((TOP + r * PATCH + dy) * SIZE + c * PATCH + dx) * 4;
            assert.equal(pixels.subarray(at, at + 3).toString('hex'), expected, `row ${r} column ${c}`);
        }
    }));
    // It goes to the cat the way an outfit does
    assert.equal(toBoardPixels(pixels).length, SIZE * SIZE * 3);
});

test('every colour is written properly and none is measured twice', () => {
    const colors = CARD.flat().filter(Boolean);
    for (const color of colors) assert.match(color, /^#[0-9a-f]{6}$/);
    assert.equal(new Set(colors).size, colors.length);
    assert.ok(colors.length >= 36);
});

test('the patches behind the cat\'s raised paws carry no colour to measure, and no other patch is touched by a paw', () => {
    const paws = sprite('twopawsup');
    CARD.forEach((row, r) => row.forEach((color, c) => {
        let covered = 0;
        for (let y = TOP + r * PATCH; y < TOP + (r + 1) * PATCH; y++) for (let x = c * PATCH; x < (c + 1) * PATCH; x++) if (paws[(y * SIZE + x) * 4 + 3] > 0) covered++;
        // A measured patch keeps at least its middle free: a paw may only clip a corner
        if (color) assert.ok(covered <= 6, `row ${r} column ${c} (${color}) has ${covered} dots under a paw`);
        else assert.ok(covered > 6, `row ${r} column ${c} is left empty although no paw is over it`);
    }));
});

test('the card has what the choice of colours needs: black and white, the dark theme\'s own colours, walls and desks on offer', () => {
    const colors = new Set(CARD.flat().filter(Boolean));
    for (const color of ['#000000', '#ffffff']) assert.ok(colors.has(color), color);
    const dark = BARS_THEMES.dark;
    for (const name of ['wall', 'desk', 'ink', 'label', 'wpm', 'empty', 'cool', 'hot', 'cpu', 'gpu', 'ram']) assert.ok(colors.has(dark[name]), `${name} ${dark[name]}`);
    assert.ok(Object.keys(ROOM_COLORS.wall).filter((wall) => colors.has(wall)).length >= 4);
    assert.ok(Object.keys(ROOM_COLORS.desk).filter((desk) => colors.has(desk)).length >= 4);
});

test('the card is a measuring tool: the window does not offer it unless the app was started for it', () => {
    const page = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');
    assert.match(page, /<div class="option" id="colorCardOption" hidden>/);
    const window = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
    assert.match(window, /\$\('colorCardOption'\)\.hidden = !card\.offered;/);
    const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
    assert.match(main, /const COLOR_CARD_ARG = '--color-card';/);
    assert.match(main, /offered: process\.argv\.includes\(COLOR_CARD_ARG\)/);
});
