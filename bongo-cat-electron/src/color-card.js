/**
 * A card of colour patches that the cat can show in place of an outfit, for finding out how its screen
 * renders colours: the screens of these cats lift dark colours and wash out others, so what looks right in
 * the app can be hard to read on the cat. A photo of this card tells which colours stay apart there.
 *
 * Seven columns by six rows of patches, each 8x8 of the cat's dots (32x32 px on its screen), on the part of
 * the cat's picture that can be seen: below the rows of bars, which lie over its first six rows of dots, and
 * above the screen's lower edge, which cuts its last rows off; its last columns are cut off too. The cat's
 * raised paws are drawn over an outfit: the patches behind them carry nothing that is measured.
 */
const SIZE = 64;
const PATCH = 8;
const COLUMNS = 7;
const ROWS = 6;
const TOP = 6; // The first row of dots below the bars
const BEHIND_PAWS = '#808080';

const CARD = [
    // Greys, from black to white: how dark tones are lifted
    ['#000000', '#202020', '#404040', '#606060', '#909090', '#c0c0c0', '#ffffff'],
    // The wall of the dark theme (last) and ever darker versions of it; the first is the ink of the frames
    ['#17131a', '#1a1630', '#221c48', '#2a2260', '#332a70', '#3e3484', '#4a3f97'],
    // Very dark walls of other hues
    ['#101828', null, '#0a2a2a', '#0c2a12', '#2a0c14', '#2a1a08', '#2a2a2a'],
    // Pure, strong colours
    ['#ff0000', null, '#ff8000', '#ffd000', '#00ff00', null, '#00ffff'],
    // What the dark theme writes and draws with now
    ['#ffd166', '#8df0a0', '#ff7a6b', '#5cc8ff', '#ff9a5c', null, '#7be08a'],
    // Desks, the label colour of the dark theme, a strong blue and a navy wall
    ['#f0a868', '#ff9020', '#e07000', '#6b4423', '#c9c1ff', '#0080ff', '#1f2a6b']
];

/** The card as the cat's 64x64 picture: RGBA, see-through where there is no patch */
function cardPixels() {
    const pixels = Buffer.alloc(SIZE * SIZE * 4);
    CARD.forEach((row, rowIndex) => row.forEach((color, column) => {
        const [red, green, blue] = [1, 3, 5].map((at) => parseInt((color || BEHIND_PAWS).slice(at, at + 2), 16));
        for (let y = TOP + rowIndex * PATCH; y < TOP + (rowIndex + 1) * PATCH; y++) {
            for (let x = column * PATCH; x < (column + 1) * PATCH; x++) pixels.set([red, green, blue, 255], (y * SIZE + x) * 4);
        }
    }));
    return pixels;
}

module.exports = { CARD, SIZE, PATCH, COLUMNS, ROWS, TOP, BEHIND_PAWS, cardPixels };
