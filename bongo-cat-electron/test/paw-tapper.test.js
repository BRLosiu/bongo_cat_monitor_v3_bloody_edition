const test = require('node:test');
const assert = require('node:assert/strict');
const PawTapper = require('../src/paw-tapper');

test('a tap puts the paw down and lifts it after the delay', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const sent = [];
    const tapper = new PawTapper((command) => sent.push(command), 200);
    tapper.tap('LEFT_PAW');
    assert.deepEqual(sent, ['PAW_FRAME:0']);
    t.mock.timers.tick(200);
    assert.deepEqual(sent, ['PAW_FRAME:0', 'PAW_FRAME:1']);
});

test('a new tap cancels the lift scheduled by the previous one', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const sent = [];
    const tapper = new PawTapper((command) => sent.push(command), 200);
    tapper.tap('LEFT_PAW');
    t.mock.timers.tick(150);
    tapper.tap('RIGHT_PAW');
    t.mock.timers.tick(150);
    assert.deepEqual(sent, ['PAW_FRAME:0', 'PAW_FRAME:2']);
    t.mock.timers.tick(50);
    assert.deepEqual(sent, ['PAW_FRAME:0', 'PAW_FRAME:2', 'PAW_FRAME:1']);
});

test('going idle cancels a pending lift', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const sent = [];
    const tapper = new PawTapper((command) => sent.push(command), 200);
    tapper.tap('RIGHT_PAW');
    tapper.idle();
    t.mock.timers.tick(500);
    assert.deepEqual(sent, ['PAW_FRAME:2', 'IDLE_START']);
});
