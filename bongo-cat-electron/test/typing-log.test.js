const test = require('node:test');
const assert = require('node:assert/strict');
const { TypingLog, ON_CAT, CAT_LABELS, normalizeOnCat, dayOf } = require('../src/typing-log');

const at = (day, hour = 10, minute = 0, second = 0) => new Date(2026, 11, day, hour, minute, second).getTime();

/** Types at an even pace: keys a second for so many seconds, from the given moment. Returns the time of the last key */
function type(log, start, seconds, keysPerSecond, { corrections = 0 } = {}) {
    const count = Math.round(seconds * keysPerSecond);
    let time = start;
    for (let i = 0; i < count; i++) {
        time = start + Math.round((i * 1000) / keysPerSecond);
        log.press(time, i < corrections);
    }
    return time;
}

test('a day of typing: keys, words, time at the keys, average speed and the share of corrections', () => {
    const log = new TypingLog();
    type(log, at(27), 120, 5, { corrections: 30 }); // 600 keys in two minutes: 60 words a minute
    const { today } = log.summary(at(27, 12));
    assert.equal(today.day, '2026-12-27');
    assert.equal(today.keys, 600);
    assert.equal(today.words, 120);
    assert.equal(today.corrections, 30);
    assert.equal(today.correctionShare, 5);
    assert.equal(today.minutes, 1); // just under two minutes between the first and the last key
    assert.equal(today.average, 60);
    assert.equal(today.best, 60);
});

test('breaks are not typing time and do not pull the average down', () => {
    const log = new TypingLog();
    const pause = type(log, at(27), 60, 5);
    type(log, pause + 20 * 60000, 60, 5); // twenty minutes away, then the same again
    const { today } = log.summary(at(27, 12));
    assert.equal(today.keys, 600);
    assert.ok(today.activeMs > 118000 && today.activeMs < 120000, String(today.activeMs));
    assert.equal(today.average, 60);
});

test('a speed counts as a record only when it is kept up, not for a burst of a few keys', () => {
    const log = new TypingLog();
    type(log, at(27), 3, 15); // 45 keys in three seconds would be 180 words a minute
    assert.equal(log.summary(at(27, 12)).today.best, 0);
    type(log, at(27, 10, 5), 24, 5); // not yet half a minute
    assert.equal(log.summary(at(27, 12)).today.best, 0);
    type(log, at(27, 10, 10), 40, 5);
    assert.equal(log.summary(at(27, 12)).today.best, 60);
    // A break in the middle starts the half minute anew
    const other = new TypingLog();
    const pause = type(other, at(27), 15, 8);
    type(other, pause + 6000, 15, 8);
    assert.equal(other.summary(at(27, 12)).today.best, 0);
});

test('beating the record of the day is told once for a run; the first run of a day only sets it', () => {
    const cheers = [];
    const log = new TypingLog({ onRecord: (record) => cheers.push(record) });
    let end = type(log, at(27), 60, 4); // 48 words a minute: the first record of the day
    assert.deepEqual(cheers, []);
    end = type(log, end + 60000, 60, 4); // the same again
    assert.deepEqual(cheers, []);
    end = type(log, end + 60000, 90, 6); // 72 words a minute
    assert.equal(cheers.length, 1, 'one cheer although the record rose with many keys of this run');
    assert.equal(cheers[0].day, '2026-12-27');
    assert.ok(cheers[0].wpm > 48 && cheers[0].wpm <= 72, String(cheers[0].wpm));
    assert.equal(log.summary(end).today.best, 72);
    end = type(log, end + 60000, 60, 6); // as fast as the record, not faster
    assert.equal(cheers.length, 1);
    type(log, end + 60000, 60, 7);
    assert.equal(cheers.length, 2);
    // The next day starts from nothing again
    type(log, at(28), 60, 9);
    assert.equal(cheers.length, 2);
    assert.equal(log.summary(at(28, 12)).today.best, 108);
});

test('the best speed ever is kept with its day, and a slower day does not change it', () => {
    const log = new TypingLog();
    type(log, at(25), 60, 7);
    type(log, at(26), 60, 5);
    assert.deepEqual(log.summary(at(26, 12)).best, { wpm: 84, day: '2026-12-25' });
    type(log, at(27), 60, 8);
    assert.deepEqual(log.summary(at(27, 12)).best, { wpm: 96, day: '2026-12-27' });
});

test('the streak counts days in a row with at least a minute of typing', () => {
    const log = new TypingLog();
    for (const day of [22, 24, 25, 26]) type(log, at(day), 90, 4);
    type(log, at(27), 20, 4); // a few lines today: not a day of typing yet
    assert.equal(log.streak(at(27, 12)), 3, 'today does not count yet, and does not break the streak');
    type(log, at(27, 13), 90, 4);
    assert.equal(log.streak(at(27, 14)), 4);
    assert.equal(log.streak(at(29)), 0, 'a day without typing ends it');
    assert.equal(new TypingLog().streak(at(27)), 0);
});

test('the history has the last seven days, oldest first, with empty days in between', () => {
    const log = new TypingLog();
    type(log, at(21), 60, 5);
    type(log, at(25), 120, 5);
    type(log, at(27), 60, 3);
    const history = log.history(at(27, 12));
    assert.deepEqual(history.map(({ day }) => day), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
    assert.deepEqual(history.map(({ keys }) => keys), [300, 0, 0, 0, 600, 0, 180]);
    assert.deepEqual(history.map(({ average }) => average), [60, 0, 0, 0, 60, 0, 36]);
    assert.equal(log.history(at(27, 12), 30).length, 30);
});

test('a day ends at midnight: keys after it belong to the next day', () => {
    const log = new TypingLog();
    type(log, at(26, 23, 59, 30), 60, 5);
    const yesterday = log.summary(at(27, 1)).history.at(-2), today = log.summary(at(27, 1)).today;
    assert.equal(yesterday.keys + today.keys, 300);
    assert.ok(yesterday.keys >= 149 && yesterday.keys <= 151, String(yesterday.keys));
    assert.equal(dayOf(at(27, 0, 0, 0)), '2026-12-27');
});

test('what the cat shows beside the clock: the chosen number, short, and the best speed of the day', () => {
    assert.deepEqual(ON_CAT, ['wpm', 'average', 'keys', 'minutes', 'corrections', 'streak', 'best']);
    const log = new TypingLog();
    type(log, at(26), 90, 7);
    type(log, at(27), 180, 5, { corrections: 63 });
    const now = at(27, 12);
    assert.deepEqual(log.forCat('wpm', 41.6, now), { label: 'WPM', value: '42', top: 60 });
    assert.deepEqual(log.forCat('average', 0, now), { label: 'AVG', value: '60', top: 60 });
    assert.deepEqual(log.forCat('keys', 0, now), { label: 'KEYS', value: '900', top: 60 });
    assert.deepEqual(log.forCat('minutes', 0, now), { label: 'MIN', value: '2', top: 60 });
    assert.deepEqual(log.forCat('corrections', 0, now), { label: 'FIX', value: '7%', top: 60 });
    assert.deepEqual(log.forCat('streak', 0, now), { label: 'DAYS', value: '2', top: 60 });
    assert.deepEqual(log.forCat('best', 0, now), { label: 'BEST', value: '84', top: 60 });
    assert.deepEqual(log.forCat('nonsense', 30, now), { label: 'WPM', value: '30', top: 60 });
    // Big numbers are cut short so that they fit beside the clock
    for (let i = 0; i < 12; i++) type(log, at(27, 13, i * 4), 200, 5);
    assert.equal(log.forCat('keys', 0, at(27, 15)).value, '12K');
    // Only letters and signs the cat's screen has
    for (const kind of ON_CAT) assert.match(log.forCat(kind, 55, now).value, /^[0-9]+[K%]?$/, kind);
    assert.deepEqual(Object.keys(CAT_LABELS), ON_CAT);
    for (const choice of ['', null, undefined, 'constructor', 7]) assert.equal(normalizeOnCat(choice), 'wpm', String(choice));
});

test('remembers across restarts, writes only when something changed and forgets very old days', () => {
    const written = [];
    const log = new TypingLog({ save: (data) => written.push(JSON.parse(JSON.stringify(data))) });
    log.flush();
    assert.equal(written.length, 0);
    type(log, at(27), 60, 5);
    log.flush();
    log.flush();
    assert.equal(written.length, 1);
    const again = new TypingLog({ saved: written[0] });
    assert.deepEqual(again.summary(at(27, 12)), log.summary(at(27, 12)));
    // After a restart the record of the day still stands and can be beaten
    const cheers = [];
    const later = new TypingLog({ saved: written[0], onRecord: (record) => cheers.push(record) });
    type(later, at(27, 15), 60, 7);
    assert.equal(cheers.length, 1);
    // Old days fall out
    const many = { days: {}, best: { wpm: 90, day: '2020-01-01' } };
    for (let i = 0; i < 500; i++) many.days[dayOf(new Date(2025, 0, 1 + i, 12).getTime())] = { keys: 10, corrections: 0, activeMs: 1000, best: 0 };
    const old = new TypingLog({ saved: many, save: (data) => written.push(data) });
    old.press(at(27));
    old.flush();
    assert.equal(Object.keys(written.at(-1).days).length, 400);
    assert.ok(written.at(-1).days['2026-12-27']);
    assert.deepEqual(written.at(-1).best, { wpm: 90, day: '2020-01-01' });
});

test('a damaged file does not stop the counting', () => {
    for (const saved of [null, undefined, 'x', { days: 'x' }, { days: { nonsense: { keys: 5 }, '2026-12-27': null, '2026-12-26': { keys: -4, corrections: 'a', activeMs: NaN, best: 1e400 } }, best: { wpm: 'fast' } }]) {
        const log = new TypingLog({ saved });
        log.press(at(27));
        const { today, best } = log.summary(at(27, 12));
        assert.equal(today.keys, 1);
        assert.deepEqual(best, { wpm: 0, day: '' });
        assert.deepEqual(log.history(at(27, 12)).at(-2), { day: '2026-12-26', keys: 0, corrections: 0, activeMs: 0, best: 0, words: 0, minutes: 0, average: 0, correctionShare: 0 });
    }
});
