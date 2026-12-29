const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('the board and the window both draw the paws over the outfit', () => {
    const firmware = fs.readFileSync(path.join(__dirname, '../../bongo_cat_V2.ino'), 'utf8');
    assert.match(firmware, /DRAW_ORDER\[NUM_LAYERS\] = \{ LAYER_BODY, LAYER_FACE, LAYER_TABLE, LAYER_ATTIRE, LAYER_PAWS, LAYER_EFFECTS \}/);
    const preview = fs.readFileSync(path.join(__dirname, '../renderer/cat-screen.js'), 'utf8');
    assert.match(preview, /this\.pawsOverOutfit \? \[outfit, paws\] : \[paws, outfit\]/);
});
