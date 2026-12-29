const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { normalizeDisplaySettings, toDeviceCommands } = require('../src/display-settings');
const { ON_CAT, CAT_LABELS } = require('../src/typing-log');

const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');

test('the choice of what the cat shows beside the clock is a setting like the others', () => {
    for (const choice of ON_CAT) assert.deepEqual(normalizeDisplaySettings({ typingOnCat: choice }), { typingOnCat: choice });
    for (const choice of ['', 'speed', 'TYPING:X', null, 7, ['wpm']]) assert.deepEqual(normalizeDisplaySettings({ typingOnCat: choice }), {}, String(choice));
    // It travels with its value, in a line of its own, not with the switches
    assert.deepEqual(toDeviceCommands({ typingOnCat: 'average' }), []);
});

test('the keyboard tells that a key was pressed and whether it was a correction, never which key', () => {
    const KeyboardMonitor = require('../src/keyboard-monitor');
    const emitter = new EventEmitter();
    const counted = [];
    emitter.on('key-counted', (event) => counted.push(event));
    const monitor = new KeyboardMonitor(emitter);
    const press = (name, time) => { monitor.handleKeyEvent({ name, state: 'DOWN' }, time); monitor.handleKeyEvent({ name, state: 'UP' }, time + 30); };
    press('A', 1000);
    press('BACKSPACE', 2000);
    press('DELETE', 3000);
    press('LEFT SHIFT', 4000);   // A modifier on its own is not typing
    press('MOUSE LEFT', 5000);
    monitor.handleKeyEvent({ name: 'B', state: 'DOWN' }, 6000);
    monitor.handleKeyEvent({ name: 'B', state: 'DOWN' }, 6040); // held: the system repeats it
    assert.deepEqual(counted, [{ time: 1000, isCorrection: false }, { time: 2000, isCorrection: true }, { time: 3000, isCorrection: true }, { time: 6000, isCorrection: false }]);
    for (const event of counted) assert.deepEqual(Object.keys(event), ['time', 'isCorrection']);
    monitor.stopMonitoring?.();
});

test('the app, the window and the cat\'s program agree on the typing numbers and the cheering', () => {
    const firmware = read('../../bongo_cat_V2.ino');
    const level = Number(/#define FIRMWARE_LEVEL (\d+)/.exec(firmware)[1]);
    const main = read('../main.js'), window = read('../renderer/app.js'), preview = read('../renderer/cat-screen.js');
    const since = Number(/const TYPING_SINCE = (\d+);/.exec(main)[1]);
    assert.equal(since, 10);
    assert.ok(level >= since);
    assert.equal(Number(/const TYPING_SINCE = (\d+);/.exec(window)[1]), since);
    // The lines the app sends are the ones the program reads
    assert.match(main, /const line = `TYPING:\$\{onCat\.label\}:\$\{onCat\.label === 'WPM' \? 0 : onCat\.value\}:\$\{onCat\.top\}`;/);
    assert.match(firmware, /command\.startsWith\("TYPING:"\)/);
    assert.match(main, /sendQuietly\('CHEER', 'high'\)/);
    assert.match(firmware, /command == "CHEER"/);
    // A cat with an older program is told neither
    assert.match(main, /if \(lastConnectionStatus\.connected !== true \|\| !\(lastConnectionStatus\.firmware >= TYPING_SINCE\)\) return;/);
    assert.match(main, /lastConnectionStatus\.firmware >= TYPING_SINCE\) esp32SerialManager\.sendQuietly\('CHEER'/);
    // Every name fits the room the program has for it, and so do the numbers
    const labelRoom = Number(/char typing_label\[(\d+)\]/.exec(firmware)[1]), valueRoom = Number(/char typing_value\[(\d+)\]/.exec(firmware)[1]);
    for (const label of Object.values(CAT_LABELS)) assert.ok(label.length < labelRoom, label);
    assert.ok('9999'.length < valueRoom && '100%'.length < valueRoom && '999K'.length < valueRoom);
    const layout = read('../../bars_layout.h');
    assert.match(layout, new RegExp(`char typingLabel\\[${labelRoom}\\]`));
    assert.match(layout, new RegExp(`char typingValue\\[${valueRoom}\\]`));
    // The cheering lasts as long and steps as fast in the preview as on the cat, and hops as high
    assert.equal(Number(/const CHEER_MS = (\d+);/.exec(preview)[1]), Number(/const uint32_t CHEER_MS = (\d+);/.exec(firmware)[1]));
    assert.equal(Number(/const CHEER_STEP_MS = (\d+);/.exec(preview)[1]), Number(/const uint32_t CHEER_STEP_MS = (\d+);/.exec(firmware)[1]));
    assert.match(firmware, /cheerStep\(\) % 4 < 2 \? -2 : 0/);
    assert.match(preview, /const CHEER_LIFT = 2;/);
    assert.match(preview, /step % 4 < 2 && !this\.calm\.matches \? CHEER_LIFT : 0/);
    // The keyboard does not hop, on the cat or in the preview
    assert.match(firmware, /layer == LAYER_TABLE \? 0 : lift/);
    assert.match(preview, /name === 'table1' \? 0 : lift \* scale/);
    // The window offers exactly what the cat can show
    const offered = /const TYPING_ON_CAT = \{([\s\S]*?)\};/.exec(window)[1];
    assert.deepEqual([...offered.matchAll(/^\s*(\w+):/gm)].map(([, key]) => key), ON_CAT);
    for (const [kind, label] of Object.entries(CAT_LABELS)) assert.ok(new RegExp(`${kind}: '[^']*\\(${label}\\)'`).test(offered), kind);
});

test('the sparks of fast typing are really drawn: the cat\'s program no longer wipes them before drawing', () => {
    const firmware = read('../../bongo_cat_V2.ino'), preview = read('../renderer/cat-screen.js'), window = read('../renderer/app.js');
    // The paws are under the app's control (PAW_FRAME), which sets and takes down the sparks itself. The regular
    // update of the animation must not clear them in the typing states: it runs between the command and the drawing
    assert.ok(!/if \(manager->current_state != ANIM_STATE_IDLE_STAGE4\) \{\s+manager->current_sprites\[LAYER_EFFECTS\] = NULL;/.test(firmware), 'the old clearing is gone');
    assert.match(firmware, /const bool typing = manager->current_state > ANIM_STATE_IDLE_STAGE4;\s+if \(!typing \? manager->current_state != ANIM_STATE_IDLE_STAGE4 : current_time - manager->paw_timer > 1000\) \{\s+manager->current_sprites\[LAYER_EFFECTS\] = NULL;/);
    // The order in the loop that made the old clearing fatal
    const loop = firmware.slice(firmware.indexOf('void loop() {'));
    assert.ok(loop.indexOf('handleSerialCommands();') < loop.indexOf('sprite_manager_update(') && loop.indexOf('sprite_manager_update(') < loop.indexOf('sprite_render_layers('));
    // The typing states come after the idle ones, which "typing" above relies on
    const states = read('../../animations_sprites.h');
    assert.match(states, /ANIM_STATE_IDLE_STAGE1 = 0,[^}]*ANIM_STATE_IDLE_STAGE4,[^}]*ANIM_STATE_TYPING_SLOW,[^}]*ANIM_STATE_TYPING_NORMAL,[^}]*ANIM_STATE_TYPING_FAST,/);
    // The smile of a long streak survives a blink also with the paws under the app's control
    assert.match(firmware, /else if \(manager->is_streak_mode && manager->current_state > ANIM_STATE_IDLE_STAGE4\) \{/);
    assert.ok(!firmware.includes('manager->is_streak_mode && manager->paw_animation_active'));
    // Drawn in the colour of the texts, on the cat and in the preview, for the cat and for pets
    assert.match(firmware, /if \(isSpark\(sprite\) && sparkColor\(\) != bars::NO_COLOR\) \{\s+dsc\.recolor = lv_color_hex\(sparkColor\(\)\);/);
    // A pet gets the cat's own sparks, drawn under it in the cat's picture: its own, smaller ones lay on the keys
    // only and could not be seen on a real screen (filmed with a camera)
    assert.match(firmware, /if \(pet && layer != LAYER_TABLE && !\(layer == LAYER_EFFECTS && isSpark\(sprite\)\)\) continue;/);
    assert.match(firmware, /petRender\(petFace, petPaws, petEffect\);/);
    assert.ok(!/PET_EFFECT_(LEFT|RIGHT)_CLICK/.test(firmware), 'the pets\' own sparks are no longer asked for');
    assert.match(preview, /const catSparks = this\.petSparksBig && isSpark\(effect\);\s+drawSprites\(context, SCREEN\.catX, SCREEN\.barsCatY, SCREEN\.catScale, catSparks \? \['table1', effect\] : \['table1'\], 'stock', this\.cheerLift\(\), sparkColor\);/);
    assert.match(preview, /effect && !catSparks && `pet_\$\{effect\}`/);
    // ... and a cat with an older program is shown with the small ones it really draws
    assert.equal(Number(/const BIG_PET_SPARKS_SINCE = (\d+);/.exec(window)[1]), 15);
    assert.match(window, /petSparksBig: !\(connection\.connected === true && connection\.firmware < BIG_PET_SPARKS_SINCE\),/);
    assert.match(preview, /this\.cheerLift\(\), theme\.text\);/);
    assert.match(preview, /this\.drawPet\(theme\.text\);/);
    // A cat with an older program shows none, so its picture in the window shows none either
    const since = Number(/const SPARKS_SINCE = (\d+);/.exec(window)[1]);
    assert.equal(since, 13);
    assert.ok(Number(/#define FIRMWARE_LEVEL (\d+)/.exec(firmware)[1]) >= since);
    assert.match(preview, /this\.pawDown && this\.sparks && this\.sparksKnown \? /);
    // And there is a way to ask the real cat what it drew
    assert.match(firmware, /command == "RENDERED\?"/);
});

test('faults that the cat\'s own program, run on a computer, showed against the app\'s picture are gone', () => {
    const firmware = read('../../bongo_cat_V2.ino'), bars = read('../../bars_screen.cpp');
    const main = read('../main.js'), preview = read('../renderer/cat-screen.js'), window = read('../renderer/app.js'), tapper = read('../src/paw-tapper.js');
    const level = Number(/#define FIRMWARE_LEVEL (\d+)/.exec(firmware)[1]);
    assert.ok(level >= 14);

    // 1. Bars alone (no clock, no typing number) stand at the very top: a change of a bar redraws all of them
    assert.match(bars, /if \(!data\.showTime && !data\.showWpm\) \{\s+if \(partsChanged\) lv_obj_invalidate_area\(data_view, &area\);\s+return;\s+\}/);

    // 2. Switching off sparks and the smile, a few seconds after the typing, leaves a resting cat alone
    for (const command of ['KEYPRESS_EFFECTS_OFF', 'KEYPRESS_HAPPY_OFF']) {
        const from = firmware.indexOf(`command == "${command}"`), handler = firmware.slice(from, firmware.indexOf('} else if (command', from + 10));
        assert.match(handler, /if \(sprite_manager\.current_state > ANIM_STATE_IDLE_STAGE4\) \{[^}]*sprite_manager_set_state\(&sprite_manager, ANIM_STATE_TYPING_NORMAL, current_time\);/, command);
        assert.equal(handler.split('sprite_manager_set_state(').length, 2, `${command} sets the state in one place only`);
    }
    // ... and for a cat with an older program the app says once more that nobody types
    assert.match(main, /const RESTS_SINCE = 14;/);
    assert.match(main, /if \(lastConnectionStatus\.firmware >= RESTS_SINCE \|\| Date\.now\(\) - lastTapAt <= 600\) return;/);
    assert.equal(main.split('restAfterTyping();').length, 3, 'after sparks off and after the smile off');

    // 3. The cat falls asleep with the app running: the app says IDLE_START when the typing ends and after
    //    connecting, and the newer program also falls asleep after PAW_IDLE, which older apps say
    assert.match(tapper, /const IDLE_COMMAND = 'IDLE_START';/);
    assert.match(main, /await sendAppearanceToDevice\(appearance\);\s+\}\s+restWhenConnected\(\);/);
    const idleStart = firmware.slice(firmware.indexOf('command == "IDLE_START"'), firmware.indexOf('command == "IDLE"'));
    assert.match(idleStart, /sprite_manager\.idle_progression_enabled = true;/);
    const pawIdle = firmware.slice(firmware.indexOf('command == "PAW_IDLE"'), firmware.indexOf('command == "KEYPRESS_EFFECTS_ON"'));
    assert.match(pawIdle, /sprite_manager_set_state\(&sprite_manager, ANIM_STATE_IDLE_STAGE1, current_time\);[\s\S]*sprite_manager\.idle_progression_enabled = true;/);

    // 4. The picture is drawn again when any of its layers changed: the sum of addresses, used before, missed some changes
    assert.ok(!firmware.includes('current_sprite_hash'));
    assert.match(firmware, /if \(sprite_manager\.current_sprites\[i\] != drawn_sprites\[i\]\) changed = true;/);
    assert.match(firmware, /if \(force_render \|\| changed\) \{\s+sprite_render_layers\(&sprite_manager, cat_canvas, current_time\);/);

    // 5. The window's picture follows the cat: no smile once the cat rests, the time to sleep counted from there
    assert.match(main, /sendToWindow\('cat-animation', \{ typing: false \}\);/);
    assert.match(preview, /this\.happy && this\.typing \? 'happy_face' : 'stock_face'/);
    assert.match(preview, /if \(changes\.typing === false && this\.typing\) this\.lastActivity = Date\.now\(\);/);

    // 6. "Przywróć domyślne" brings back the full set of bars too
    assert.match(window, /changeSettings\(\{ \.\.\.DEFAULTS, selectedStats: \[\.\.\.PRESETS\.Wszystkie\] \}\);/);
});

test('the preview enlarges pictures the way the cat\'s drawing library does', () => {
    const preview = read('../renderer/cat-screen.js');
    const boardZoom = new Function(`${/function boardZoom\(size, scale\) \{[\s\S]*?\n\}/.exec(preview)[0]}; return boardZoom;`)();
    // The cat, 64 dots four times: every dot 4 px, the whole picture 2 px up and left of a plain enlargement
    assert.deepEqual(boardZoom(64, 4), Array.from({ length: 65 }, (_, dot) => 4 * dot - 2));
    assert.match(preview, /const zoomShift = \(scale\) => scale \/ 2;/);
    // A pet, 80 by 76 dots three times: the library's step is 85/256 of a dot for a px, not a third. Over 80 dots
    // that does not add up to a whole px, so every dot is 3 px and the picture lies 1 px up and left
    const columns = boardZoom(80, 3), rows = boardZoom(76, 3);
    assert.deepEqual(columns, Array.from({ length: 81 }, (_, dot) => 3 * dot - 1));
    assert.deepEqual(rows, Array.from({ length: 77 }, (_, dot) => 3 * dot - 1));
    // ... which a wider picture would no longer do
    const wide = boardZoom(100, 3);
    assert.ok(wide.slice(1).some((start, dot) => start - wide[dot] === 4));
    // The library's own rule, written out: the dot shown at a px
    const dotAt = (px, size, scale) => Math.floor(((px - size / 2 * scale) * Math.floor(65536 / (256 * scale)) + size / 2 * 256 + 128) / 256);
    for (let dot = 0; dot < 80; dot++) for (let px = columns[dot]; px < columns[dot + 1]; px++) assert.equal(dotAt(px, 80, 3), dot);
});

test('sparks that were on are on again after a short break in typing', () => {
    const main = read('../main.js'), monitor = read('../src/keyboard-monitor.js'), firmware = read('../../bongo_cat_V2.ino');
    // The cat is told to rest after 1 s without keys, the app keeps sparks on through breaks of up to 3 s ...
    assert.ok(Number(/this\.idleTimeout = (\d+);/.exec(monitor)[1]) < Number(/this\.streakIdleTimeout = (\d+);/.exec(monitor)[1]));
    // ... and the cat's program shows sparks only in the state that KEYPRESS_EFFECTS_ON puts it in (or with the smile on)
    assert.match(firmware, /if \(sprite_manager\.current_state == ANIM_STATE_TYPING_FAST \|\|\s+sprite_manager\.current_state == ANIM_STATE_TYPING_STREAK \|\|\s+sprite_manager\.is_streak_mode\) \{\s+sprite_manager\.current_sprites\[LAYER_EFFECTS\] = v2_get_sprite\(SPRITE_LEFT_CLICK_EFFECT\);/);
    // So the first key after a rest says it again, before the paw
    assert.match(main, /sparksAreOn = effectData\.action === 'enable';/);
    assert.match(main, /if \(catRests && sparksAreOn\) esp32SerialManager\.sendQuietly\('KEYPRESS_EFFECTS_ON', 'high'\);\s+catRests = false;\s+pawTapper\.tap\(frameData\.frame\);/);
    assert.match(main, /if \(idle\) \{\s+catRests = true;\s+pawTapper\.idle\(\);/);
});

test('what a hop lifts out of the cat\'s picture is cut off in the preview as on the board', () => {
    const preview = read('../renderer/cat-screen.js'), firmware = read('../../bongo_cat_V2.ino');
    // The board draws every layer but the keyboard higher by the hop, inside a picture of 64 dots: the tip of a tall hat leaves it
    assert.match(firmware, /lv_canvas_draw_img\(canvas, 0, layer == LAYER_TABLE \? 0 : lift, toDraw, &dsc\);/);
    const draw = /function drawSprites\([\s\S]*?\n\}/.exec(preview)[0];
    assert.match(draw, /context\.rect\(x - shift, y - shift, size, size\);\s+context\.clip\(\);/);
    assert.ok(draw.indexOf('context.clip()') < draw.indexOf('context.drawImage(') && draw.indexOf('context.drawImage(') < draw.indexOf('context.restore()'));
});
