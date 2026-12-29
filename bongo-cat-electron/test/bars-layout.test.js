const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { drawBars, deskRow, BARS_THEMES, ROOM_COLORS, withRoom } = require('../renderer/bars-layout');

const FULL = { hour: 13, minute: 5, showTime: true, hours24: true, wpm: 64, showWpm: true, cpu: 37, cpuTemp: 62, gpu: 81, gpuTemp: 71, ram: 45, keys: null };
const CASES = [
    FULL,
    { ...FULL, keys: 26 },
    { ...FULL, hours24: false, hour: 0, minute: 0, wpm: 128, cpu: 100, cpuTemp: 101, gpu: 0, gpuTemp: 0 },
    { ...FULL, hours24: false, hour: 23, wpm: 7 },
    { ...FULL, cpu: null, gpuTemp: null, ram: null },
    { ...FULL, showTime: false, showWpm: false, cpu: 4, gpu: 5, ram: 96 },
    { ...FULL, cpu: null, cpuTemp: null, gpu: null, gpuTemp: null, ram: null, keys: 1234567, showWpm: false },
    // Another number about typing beside the clock, and the best speed of the day below it
    { ...FULL, typing: { label: 'AVG', value: '52' }, top: 87 },
    { ...FULL, keys: 26, typing: { label: 'KEYS', value: '12K' }, top: 104 },
    { ...FULL, hours24: false, hour: 23, typing: { label: 'FIX', value: '7%' }, top: 0 },
    { ...FULL, hours24: false, hour: 22, minute: 48, typing: { label: 'DAYS', value: '365' }, top: 199 },
    { ...FULL, typing: { label: 'MIN', value: '45' }, top: null },
    { ...FULL, showTime: false, typing: { label: 'BEST', value: '120' }, top: 96 },
    { ...FULL, wpm: 42, top: 60 },
    // The user's own wall and desk: a dark wall, a light one, only a desk, only a wall
    { ...FULL, room: { wall: '#0d5a5a', desk: '#6b4423' }, typing: { label: 'AVG', value: '52' }, top: 87 },
    { ...FULL, room: { wall: '#fff3d6', desk: '#5c8fd6' } },
    { ...FULL, room: { wall: '', desk: '#2a2a2e' } },
    { ...FULL, room: { wall: '#17131a', desk: '' }, cpu: 0, gpu: 100 }
];

const themeOf = (data, theme) => withRoom(BARS_THEMES[theme], data.room?.wall, data.room?.desk);
const rectangles = (data, theme = 'dark') => {
    const all = [];
    drawBars(data, themeOf(data, theme), (...rectangle) => all.push(rectangle.join(' ')));
    return all;
};

test('everything stays on the screen and above the cat', () => {
    for (const data of CASES) {
        for (const rectangle of rectangles(data)) {
            const [x, y, width, height] = rectangle.split(' ').map(Number);
            assert.ok(x >= 0 && y >= 0 && x + width <= 240 && y + height <= 118, rectangle);
        }
    }
});

test('the clock and the rows keep their distance', () => {
    const tops = rectangles(FULL).map((rectangle) => rectangle.split(' ').map(Number)).filter(([x]) => x < 50);
    const clockBottom = Math.max(...tops.filter(([, y]) => y < 40).map(([, y, , height]) => y + height));
    const rowsTop = Math.min(...tops.filter(([, y]) => y >= 40).map(([, y]) => y));
    assert.ok(rowsTop - clockBottom >= 16);
});

/** Contrast between two colours the way accessibility guidelines count it */
function contrast(a, b) {
    const light = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
}

test('all texts are readable in both themes', () => {
    for (const theme of Object.values(BARS_THEMES)) {
        for (const name of ['text', 'label', 'wpm', 'cool', 'warm', 'hot']) {
            assert.ok(contrast(theme[name], theme.wall) >= 3, `${name} ${theme[name]} on ${theme.wall}`);
        }
    }
});

test('parts that were switched off leave no trace', () => {
    assert.deepEqual(rectangles({ ...FULL, showTime: false, showWpm: false, cpu: null, cpuTemp: null, gpu: null, gpuTemp: null, ram: null }), []);
});

/** Compiles the board's own code with whatever compiler this computer has */
function compileBoardLayout(folder) {
    const source = path.join(folder, 'print.cpp');
    const program = path.join(folder, 'print.exe');
    const header = path.join(__dirname, '..', '..', 'bars_layout.h').replace(/\\/g, '/');
    const values = ['hour', 'minute', 'wpm', 'cpu', 'cpuTemp', 'gpu', 'gpuTemp', 'ram', 'keys'];
    const number = (value) => (value === null || value === undefined ? 'BarsData::HIDDEN' : Number(value));
    const own = (color) => (color ? `0x${color.slice(1)}u` : 'bars::NO_COLOR');
    const typing = ({ typing: shown, top }) => `${shown ? `snprintf(d.typingLabel, sizeof(d.typingLabel), "%s", "${shown.label}"); snprintf(d.typingValue, sizeof(d.typingValue), "%s", "${shown.value}");` : ''} d.top = ${number(top)};`;
    fs.writeFileSync(source, `#include "${header}"
#include <initializer_list>
int main() {
    auto print = [](int x, int y, int w, int h, uint32_t color) { printf("%d %d %d %d #%06x\\n", x, y, w, h, color); };
${CASES.map((data) => `    { BarsData d; ${values.map((key) => `d.${key} = ${number(data[key])};`).join(' ')} d.showTime = ${data.showTime}; d.showWpm = ${data.showWpm}; d.hours24 = ${data.hours24}; ${typing(data)} for (const bars::Theme* theme : {&bars::DARK, &bars::LIGHT}) { const bars::Theme own = bars::withRoom(*theme, ${own(data.room?.wall)}, ${own(data.room?.desk)}); bars::draw(d, own, print); printf("room #%06x #%06x #%06x #%06x\\n", own.wall, own.desk, own.ink, own.empty); printf("end\\n"); } }`).join('\n')}
    for (const bars::Theme* theme : {&bars::DARK, &bars::LIGHT}) printf("#%06x #%06x #%06x ", theme->wall, theme->desk, theme->ink);
    printf("end\\n");
    for (int i = -1; i < 64; ++i) printf("%d ", bars::deskRow(i));
}`);
    const visualStudio = 'C:\\Program Files (x86)\\Microsoft Visual Studio\\18\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64.bat';
    if (process.platform === 'win32' && fs.existsSync(visualStudio)) {
        const batch = path.join(folder, 'build.cmd');
        fs.writeFileSync(batch, `@call "${visualStudio}" >nul\r\n@cl /nologo /EHsc /std:c++17 "${source}" /Fe:"${program}" /Fo:"${folder}\\\\"\r\n`);
        const result = spawnSync('cmd', ['/d', '/c', batch], { encoding: 'utf8' });
        if (result.status !== 0) throw new Error(result.stdout + result.stderr);
        return program;
    }
    for (const compiler of ['g++', 'clang++']) {
        if (spawnSync(compiler, ['-std=c++17', source, '-o', program]).status === 0) return program;
    }
    return null;
}

test('the board draws exactly the same picture as the app', (t) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'bongo-bars-'));
    t.after(() => fs.rmSync(folder, { recursive: true }));
    const program = compileBoardLayout(folder);
    if (!program) return t.skip('no C++ compiler on this computer');
    const [...parts] = spawnSync(program, { encoding: 'utf8' }).stdout.replace(/\r/g, '').split('end\n');
    const themes = ['dark', 'light'];
    CASES.forEach((data, index) => themes.forEach((theme, k) => {
        const { wall, desk, ink, empty } = themeOf(data, theme);
        assert.deepEqual(parts[index * 2 + k].trim().split('\n').filter(Boolean), [...rectangles(data, theme), `room ${wall} ${desk} ${ink} ${empty}`]);
    }));
    assert.deepEqual(parts.at(-2).trim().split(' '), themes.flatMap((theme) => {
        const { wall, desk, ink } = BARS_THEMES[theme];
        return [wall, desk, ink];
    }));
    assert.deepEqual(parts.at(-1).trim().split(' ').map(Number), Array.from({ length: 65 }, (_, i) => deskRow(i - 1)));
});

test('beside the clock: the chosen number with its name, and the best speed of the day below it', () => {
    const texts = (data) => rectangles(data).map((rectangle) => rectangle.split(' ')).filter(([x, y]) => Number(x) > 130 && Number(y) < 46);
    const bottom = (list) => Math.max(...list.map(([, y, , height]) => Number(y) + Number(height)));
    const plain = texts(FULL), withTop = texts({ ...FULL, typing: { label: 'AVG', value: '52' }, top: 87 });
    // Without a best speed nothing moves: a cat with an older program, or an app without the numbers, looks as before
    assert.deepEqual(rectangles({ ...FULL, typing: { label: 'WPM', value: '64' }, top: null }), rectangles(FULL));
    assert.equal(bottom(plain), 32);
    // With it there are two lines, both above the rows and clear of them
    assert.equal(bottom(withTop), 44);
    for (const keys of [null, 26]) {
        const all = rectangles({ ...FULL, keys, typing: { label: 'KEYS', value: '12K' }, top: 104 }).map((rectangle) => rectangle.split(' ').map(Number));
        const rowsTop = Math.min(...all.filter(([x, y]) => x < 50 && y >= 40).map(([, y]) => y));
        assert.ok(rowsTop - 44 >= 5, `rows start at ${rowsTop}`);
    }
    // Nothing of it runs into the clock, also with AM/PM and the longest numbers
    for (const data of CASES.filter(({ top }) => top !== null && top !== undefined)) {
        const all = rectangles(data).map((rectangle) => rectangle.split(' ').map(Number));
        const clock = all.filter(([x, y, , , ]) => y < 40 && x < 130);
        const clockRight = data.showTime ? Math.max(...clock.map(([x, , width]) => x + width)) : 0;
        const typing = all.filter(([x, y]) => y < 46 && x >= 130);
        const overlapping = typing.filter(([x]) => x < clockRight + 6);
        assert.deepEqual(overlapping, [], JSON.stringify(data));
    }
});

test('the cat\'s screen has every letter the names beside the clock need', () => {
    const { LETTERS } = require('../renderer/bars-layout');
    const { CAT_LABELS } = require('../src/typing-log');
    for (const label of [...Object.values(CAT_LABELS), 'TOP']) for (const letter of label) assert.ok(LETTERS[letter], `${label}: ${letter}`);
    const font = fs.readFileSync(path.join(__dirname, '..', '..', 'bars_font.h'), 'utf8');
    for (const [letter, dots] of Object.entries(LETTERS)) {
        if (letter === '°') continue;
        const rows = Array.from({ length: 7 }, (_, row) => `0x${parseInt(dots.slice(row * 5, row * 5 + 5).replace(/#/g, '1').replace(/\./g, '0'), 2).toString(16).padStart(2, '0')}`).join(', ');
        assert.ok(font.includes(`{'${letter}', {${rows}}}`), `the board draws ${letter} differently`);
    }
});

test('own colours of the wall and the desk: the theme stays as it is without them, and the texts follow the wall', () => {
    for (const theme of Object.values(BARS_THEMES)) {
        assert.deepEqual(withRoom(theme, '', ''), theme);
        assert.deepEqual(withRoom(theme, undefined, null), theme);
        assert.deepEqual(withRoom(theme, '', '#5c8fd6'), { ...theme, desk: '#5c8fd6' });
    }
    // A dark wall takes the dark theme's texts also when the light theme is on, and the other way round
    const onDark = withRoom(BARS_THEMES.light, '#1f2a6b', '');
    assert.equal(onDark.text, BARS_THEMES.dark.text);
    assert.equal(onDark.wall, '#1f2a6b');
    assert.equal(onDark.desk, BARS_THEMES.light.desk, 'the desk stays the theme\'s until it is chosen too');
    const onLight = withRoom(BARS_THEMES.dark, '#fff3d6', '#6b4423');
    assert.equal(onLight.text, BARS_THEMES.light.text);
    assert.equal(onLight.desk, '#6b4423');
    // The empty part of a bar is the wall, a little darker, so that it shows on any wall
    assert.equal(withRoom(BARS_THEMES.dark, '#ffffff', '').empty, '#efefef');
    assert.equal(withRoom(BARS_THEMES.dark, '#000000', '').empty, '#000000');
});

test('every wall on offer keeps all the texts readable, and a full bar apart from an empty one', () => {
    const walls = Object.keys(ROOM_COLORS.wall), desks = Object.keys(ROOM_COLORS.desk);
    assert.ok(walls.length >= 10 && desks.length >= 8);
    for (const color of [...walls, ...desks]) assert.match(color, /^#[0-9a-f]{6}$/);
    assert.ok(walls.includes(BARS_THEMES.dark.wall) && walls.includes(BARS_THEMES.light.wall), 'the themes\' own walls can be chosen too');
    assert.ok(desks.includes(BARS_THEMES.dark.desk) && desks.includes(BARS_THEMES.light.desk));
    for (const wall of walls) {
        for (const base of Object.values(BARS_THEMES)) {
            const theme = withRoom(base, wall, '');
            for (const name of ['text', 'label', 'wpm', 'cool', 'warm', 'hot']) {
                assert.ok(contrast(theme[name], wall) >= 3, `${ROOM_COLORS.wall[wall]} ${wall}: ${name} ${theme[name]} has contrast ${contrast(theme[name], wall).toFixed(2)}`);
            }
            for (const name of ['cpu', 'gpu', 'ram']) {
                assert.ok(contrast(theme[name], theme.empty) >= 2, `${ROOM_COLORS.wall[wall]} ${wall}: a ${name} bar on its empty part ${theme.empty} has contrast ${contrast(theme[name], theme.empty).toFixed(2)}`);
            }
        }
    }
    // Names are unlike each other, so that the choice can be read out
    for (const names of [Object.values(ROOM_COLORS.wall), Object.values(ROOM_COLORS.desk)]) assert.equal(new Set(names).size, names.length);
});

test('any colour may be a wall; the app can tell when the numbers would be hard to read on it', () => {
    const { contrast: shared, readability } = require('../renderer/bars-layout');
    assert.equal(Math.round(shared('#000000', '#ffffff')), 21);
    assert.equal(shared('#123456', '#123456'), 1);
    assert.ok(Math.abs(shared('#ffd000', '#1a1630') - contrast('#ffd000', '#1a1630')) < 0.01, 'the same measure as these tests use');
    // The themes and every wall on offer read well...
    for (const theme of Object.values(BARS_THEMES)) assert.ok(readability(theme) >= 3);
    for (const wall of Object.keys(ROOM_COLORS.wall)) assert.ok(readability(withRoom(BARS_THEMES.dark, wall, '')) >= 3, wall);
    // ...a wall of middling brightness does not, whichever texts it gets, and neither does one in a text's own colour
    for (const wall of ['#808080', '#8a8f3c', '#ffd000', '#00c8c8']) assert.ok(readability(withRoom(BARS_THEMES.dark, wall, '')) < 3, wall);
    // The desk has no say in it
    assert.equal(readability(withRoom(BARS_THEMES.dark, '', '#808080')), readability(BARS_THEMES.dark));
    const window = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
    assert.match(window, /readability\(withRoom\(BARS_THEMES\[settings\.screenStyle\] \|\| BARS_THEMES\.dark, settings\.wallColor, ''\)\) < 3/);
    assert.match(window, /<input type="color" id="\$\{key\}Own"/);
});

test('the dark theme keeps to what a camera measured on a real cat\'s screen', () => {
    const { dark, light } = BARS_THEMES;
    // Only pure black stays dark there from every side: the wall and the empty part of a bar
    assert.equal(dark.wall, '#000000');
    assert.equal(dark.empty, '#000000');
    assert.equal(dark.ink, '#000000', 'the edge of the desk left of the cat\'s picture goes on in the black of the picture\'s lines');
    // The line around a bar has to show on black, also from the owner's seat, where nearly black inks do not
    assert.ok(contrast(dark.frame, dark.wall) >= 2, `the line around a bar on the wall: ${contrast(dark.frame, dark.wall).toFixed(2)}`);
    for (const name of ['cpu', 'gpu', 'ram']) assert.ok(contrast(dark[name], dark.frame) >= 3, name);
    // A desk without blue in it, apart from the wall and from the white cat
    assert.equal(parseInt(dark.desk.slice(5), 16), 0);
    assert.ok(contrast(dark.desk, dark.wall) >= 3 && contrast('#ffffff', dark.desk) >= 2);
    // On a wall of the user's the line stays nearly black, as it was before, and the light theme is as it was
    assert.equal(withRoom(dark, '#4a3f97', '').frame, '#17131a');
    assert.equal(withRoom(light, '#fff3d6', '').frame, '#000000');
    assert.equal(light.frame, light.ink);
});
