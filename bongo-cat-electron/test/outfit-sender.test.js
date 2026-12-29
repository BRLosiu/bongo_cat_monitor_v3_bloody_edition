const test = require('node:test');
const assert = require('node:assert/strict');
const OutfitSender = require('../src/outfit-sender');
const { PIXEL_BYTES } = require('../src/custom-outfit');

/** Behaves like the board: confirms rows and accepts the picture only when all of them came */
function createBoard({ loseRowOnce = null, connected = true } = {}) {
    const listeners = new Set();
    const board = { sent: [], rows: new Set(), connected, most: 0, unread: 0 };
    const say = (line) => setImmediate(() => [...listeners].forEach((listener) => listener(line)));
    board.serial = {
        getConnectionStatus: () => ({ isConnected: board.connected }),
        waitForResponse: (matches, timeoutMs) => new Promise((resolve, reject) => {
            const timer = setTimeout(() => { listeners.delete(listener); reject(new Error('no answer')); }, Math.min(timeoutMs, 50));
            const listener = (line) => {
                if (!matches(line)) return;
                clearTimeout(timer);
                listeners.delete(listener);
                resolve(line);
            };
            listeners.add(listener);
        }),
        sendCommand: async (command) => {
            board.sent.push(command);
            if (command === 'OUTFIT_BEGIN') board.rows.clear();
            const row = /^OUTFIT:(\d+):/.exec(command)?.[1];
            if (row !== undefined) {
                if (Number(row) === loseRowOnce) loseRowOnce = null;
                else { board.rows.add(row); say(`OUTFIT_ROW:${row}`); }
            }
            if (command.startsWith('OUTFIT_END')) say(board.rows.size === 64 ? 'OUTFIT_OK' : 'OUTFIT_FAILED');
        }
    };
    return board;
}

const outfit = (fill) => ({ pixels: Buffer.alloc(PIXEL_BYTES, fill).toString('base64') });
const starts = (board) => board.sent.filter((command) => command === 'OUTFIT_BEGIN').length;

test('sends an outfit once, and again only when it changed or the board restarted', async () => {
    const board = createBoard();
    const sender = new OutfitSender(board.serial);
    await sender.send(outfit(1));
    await sender.send(outfit(1));
    assert.equal(starts(board), 1);
    await sender.send(outfit(2));
    assert.equal(starts(board), 2);
    sender.reset();
    await sender.send(outfit(2));
    assert.equal(starts(board), 3);
});

test('starts over when a row was lost, also in the middle of a group', async () => {
    for (const row of [20, 23]) {
        const board = createBoard({ loseRowOnce: row });
        await new OutfitSender(board.serial).send(outfit(3));
        assert.equal(starts(board), 2);
        assert.equal(board.rows.size, 64);
    }
});

test('gives up when the cat is gone', async () => {
    const board = createBoard({ loseRowOnce: 7, connected: false });
    await assert.rejects(new OutfitSender(board.serial).send(outfit(4)));
    assert.equal(starts(board), 1);
});
