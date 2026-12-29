const test = require('node:test');
const assert = require('node:assert/strict');
const LegacyCat = require('../src/legacy-cat');

test('shows stats and typing with the commands the older program knows', () => {
    const sent = [];
    const cat = new LegacyCat((command) => sent.push(command));
    cat.showStats({ cpu: { usage: 17.4 }, memory: { usage: 41.6 } });
    cat.showTyping(0);
    cat.showTyping(40);
    cat.showTyping(80);
    cat.showTyping(0);
    cat.showTyping(0);
    assert.deepEqual(sent, ['CPU:17', 'RAM:42', 'SPEED:406', 'SPEED:312', 'STREAK_ON', 'STOP', 'IDLE_START', 'STREAK_OFF']);
});
