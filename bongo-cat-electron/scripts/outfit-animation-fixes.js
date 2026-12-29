/**
 * Corrections that make the outfits work with everything that moves on the cat: blinking, sleeping,
 * the happy face and the paws. The pictures were made for a cat that stands still.
 */
const { flatten, strengthen } = require('./flatten-colors');

const SIZE = 64;
const at = (x, y) => (y * SIZE + x) * 4;
const light = (p, i) => (p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 10;
const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Touching groups of the pixels for which test is true; diagonal neighbours count */
function pieces(pixels, test) {
  const seen = new Uint8Array(SIZE * SIZE);
  const found = [];
  for (let start = 0; start < SIZE * SIZE; start++) {
    if (seen[start] || !test(start * 4)) continue;
    const piece = [];
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const index = queue.pop();
      piece.push(index);
      const x = index % SIZE;
      const y = (index - x) / SIZE;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          const next = ny * SIZE + nx;
          if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || seen[next] || !test(next * 4)) continue;
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    found.push(piece);
  }
  return found;
}

/** Specks left over from cutting the picture out: they hung in the air beside the cat once its paw moved away */
function dropSpecks(pixels, smallest = 10) {
  for (const piece of pieces(pixels, (i) => pixels[i + 3] > 0)) {
    if (piece.length < smallest) piece.forEach((index) => pixels.fill(0, index * 4, index * 4 + 4));
  }
}

/** The glass that starts at the seed and is closed in by a dark frame, as a list of pixel indexes */
function glassFrom(pixels, seedX, seedY, darkest = 110) {
  const inside = new Set([seedY * SIZE + seedX]);
  const queue = [...inside];
  while (queue.length) {
    const index = queue.pop();
    const x = index % SIZE;
    const y = (index - x) / SIZE;
    for (const [dx, dy] of NEAR) {
      const next = (y + dy) * SIZE + x + dx;
      if (x + dx < 0 || y + dy < 0 || x + dx >= SIZE || y + dy >= SIZE || inside.has(next)) continue;
      if (pixels[next * 4 + 3] === 0) throw new Error('The glass is not closed in');
      if (light(pixels, next * 4) < darkest) continue;
      inside.add(next);
      queue.push(next);
    }
  }
  return inside;
}

/** The part of the picture that is the hat itself: its largest piece, without what must stay where it is */
function hatOf(id, pixels) {
  // The pirate's patch and its strap stay on the eye
  const fixed = id === 'pirat' ? (i) => Math.floor(i / 4 / SIZE) >= 21 && (i / 4) % SIZE <= 30 : () => false;
  return pieces(pixels, (i) => pixels[i + 3] > 0 && !fixed(i)).sort((a, b) => b.length - a.length)[0];
}

/**
 * Enlarges and moves one part of the picture (a list of pixel indexes), around the middle of its lower edge.
 * Returns the new picture, or null when a part of it would fall off the 64x64 canvas.
 */
function resize(pixels, part, wider, taller, dx, dy) {
  const xs = part.map((index) => index % SIZE);
  const ys = part.map((index) => Math.floor(index / SIZE));
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const middle = (left + right) / 2;
  const inPart = new Set(part);
  const out = Buffer.from(pixels);
  part.forEach((index) => out.fill(0, index * 4, index * 4 + 4));
  for (let y = Math.floor(bottom + dy - (bottom - top + 1) * taller); y <= bottom + dy + 1; y++) {
    for (let x = Math.floor(middle + dx - (middle - left + 1) * wider); x <= Math.ceil(middle + dx + (right - middle + 1) * wider); x++) {
      const fromX = Math.round(middle + (x - middle - dx) / wider);
      const fromY = Math.round(bottom + (y - bottom - dy) / taller);
      if (fromX < 0 || fromY < 0 || fromX >= SIZE || fromY >= SIZE || !inPart.has(fromY * SIZE + fromX)) continue;
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
      pixels.copy(out, at(x, y), at(fromX, fromY), at(fromX, fromY) + 4);
    }
  }
  return out;
}

// Where each hat moves so that it stands in the middle between the ears: [wider, taller, right, down].
// Every hat keeps the size it has in the reference drawing: enlarging a finished picture smears its details
// (the skull on the pirate's hat, the stones of the crown), so wider and taller stay 1.
// The shifts were measured on the frames of the animation.
// The second reference drawing is taken as it stands; only the small hats are moved a dot or two,
// so that they stand exactly in the middle between the ears
const HAT_FIT = {
  gentelman: [1, 1, 1, 0],
  fez: [1, 1, -1, 0],
  impreza: [1, 1, -1, 0]
};

/**
 * Where a hat met the head it had no line of its own. Moved, such an edge may hang over the wall,
 * and a violet or blue edge looks there like a rest of the wall of the drawing. It gets a dark line.
 */
function lineBareEdges(pixels, onCat) {
  const shown = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && pixels[at(x, y) + 3] > 0;
  const bare = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!shown(x, y)) continue;
      const i = at(x, y);
      const brightness = 0.3 * pixels[i] + 0.59 * pixels[i + 1] + 0.11 * pixels[i + 2];
      const atWall = NEAR.some(([dx, dy]) => !shown(x + dx, y + dy) && !onCat(x + dx, y + dy));
      if (atWall && brightness >= 62 && brightness < 150 && pixels[i + 2] > pixels[i] && pixels[i + 2] > pixels[i + 1] + 14) bare.push(i);
    }
  }
  bare.forEach((i) => pixels.set([0, 0, 0], i));
}

const FIXES = {
  // The patch was only an outline, so the eye blinked and slept through it
  pirat(pixels) {
    const rows = { 23: [20, 25], 24: [20, 25], 25: [20, 25], 26: [20, 25], 27: [20, 25], 28: [21, 24] };
    const patch = [...pixels.subarray(at(22, 25), at(22, 25) + 3)]; // The colour the patch has in the drawing
    for (const [y, [from, to]] of Object.entries(rows)) {
      for (let x = from; x <= to; x++) if (pixels[at(x, Number(y)) + 3] === 0) pixels.set([...patch, 255], at(x, Number(y)));
    }
  },


  // Black glasses on a black cat were two white glints in the dark: a thin grey rim shows their shape
  okulary(pixels) {
    const rim = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (pixels[at(x, y) + 3] > 0) continue;
        if (NEAR.some(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < SIZE && y + dy < SIZE && pixels[at(x + dx, y + dy) + 3] > 0)) rim.push(at(x, y));
      }
    }
    rim.forEach((i) => pixels.set([96, 96, 104, 255], i));
  },

  // The helmet had a face painted on its glass: the cat neither blinked nor slept in it, and it was
  // a white face on every fur. Now the glass is a see-through tint and the cat's own face shows
  astronauta(pixels) {
    const glass = glassFrom(pixels, 30, 22);
    // The painted eyes and mouth: small islands with glass all around
    for (const island of pieces(pixels, (i) => pixels[i + 3] > 0 && !glass.has(i / 4))) {
      const closedIn = island.length <= 16 && island.every((index) => NEAR.every(([dx, dy]) => {
        const next = index + dy * SIZE + dx;
        return glass.has(next) || island.includes(next);
      }));
      if (closedIn) island.forEach((index) => glass.add(index));
    }
    for (const index of glass) {
      const i = index * 4;
      const shine = light(pixels, i) >= 232; // The reflection stays brighter than the rest
      if (light(pixels, i) < 110) pixels.set([180, 188, 201], i);
      pixels[i + 3] = shine ? 170 : 105;
    }
    // In the drawing the right paw peeped out from under the helmet. The cat draws its own paw, so what was left
    // of the drawn one, a few pink and white dots below the ear piece, goes; the ear piece gets its line back
    for (let y = 38; y < SIZE; y++) {
      for (let x = 47; x < SIZE; x++) if (y >= 39 || x >= 49) pixels.fill(0, at(x, y), at(x, y) + 4);
    }
    for (const x of [51, 52]) if (pixels[at(x, 37) + 3] > 0) pixels.set([0, 0, 0, 255], at(x, 37));
  },

  // A samurai's mask covers the nose. In the drawing it began under the mouth, which stayed in sight above it
  samuraj(pixels) {
    const line = [0, 0, 0, 255];
    const red = [223, 70, 90, 255];
    const pale = [245, 133, 158, 255];
    const rows = { 26: '.#######.', 27: '#ppppppp#', 28: 'rrrrrrrr#', 29: 'rrrrrrrr#', 30: '......rr#' };
    for (const [y, row] of Object.entries(rows)) {
      [...row].forEach((dot, column) => {
        if (dot !== '.') pixels.set(dot === '#' ? line : dot === 'p' ? pale : red, at(25 + column, Number(y)));
      });
    }
    // One row of the cat stays free under the left eye, or the eye and the mask's line run into one blot
    for (let x = 19; x <= 24; x++) pixels.fill(0, at(x, 28), at(x, 28) + 4);
    pixels.set(line, at(25, 28));
  },

  // The halo came out of the drawing as a muddy disc with a broken line. It is drawn anew: a gold ring, leaning with the head
  aureola(pixels) {
    const [halo] = pieces(pixels, (i) => pixels[i + 3] > 0).filter((piece) => piece.every((index) => Math.floor(index / SIZE) <= 16));
    halo.forEach((index) => pixels.fill(0, index * 4, index * 4 + 4));
    for (let y = 2; y <= 17; y++) {
      for (let x = 34; x <= 58; x++) {
        const dx = x - 46;
        const dy = y - 9.5 - dx / 3;
        const distance = (dx / 9.5) ** 2 + (dy / 4.2) ** 2;
        if (distance < 0.3 || distance > 1.38) continue;
        const gold = dy < -1 ? [255, 232, 120] : dy > 1.5 ? [226, 170, 40] : [247, 205, 64];
        pixels.set(distance >= 0.5 && distance <= 1 ? [...gold, 255] : [0, 0, 0, 255], at(x, y));
      }
    }
  },

  // In the second reference the wizard's hat is the violet of the wall behind it, so cutting it out left only
  // its line and its band. Everything the line closes in is the hat, and gets its violet back
  wizard2(pixels, { onCat }) {
    const violet = [128, 0, 255, 255];
    const inCanvas = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
    const solid = (x, y) => inCanvas(x, y) && pixels[at(x, y) + 3] > 0;
    // The line has gaps of a dot here and there. Thickened by one dot it is closed, and what it then
    // shuts off from the edge of the picture is the inside of the hat
    const wall = new Uint8Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        let near = solid(x, y);
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (solid(x + dx, y + dy)) near = true;
        wall[y * SIZE + x] = near ? 1 : 0;
      }
    }
    const outside = new Uint8Array(SIZE * SIZE);
    const queue = [];
    for (let i = 0; i < SIZE; i++) for (const [x, y] of [[i, 0], [i, SIZE - 1], [0, i], [SIZE - 1, i]]) if (!wall[y * SIZE + x] && !outside[y * SIZE + x]) { outside[y * SIZE + x] = 1; queue.push([x, y]); }
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of NEAR) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inCanvas(nx, ny) || outside[ny * SIZE + nx] || wall[ny * SIZE + nx]) continue;
        outside[ny * SIZE + nx] = 1;
        queue.push([nx, ny]);
      }
    }
    const inside = new Uint8Array(SIZE * SIZE);
    for (let index = 0; index < SIZE * SIZE; index++) if (!wall[index] && !outside[index]) inside[index] = 1;
    // A narrow part, like the rim of the brim, has no room left once its line is thickened: it is found with the line as it is
    const open = new Uint8Array(SIZE * SIZE);
    const waiting = [];
    for (let i = 0; i < SIZE; i++) for (const [x, y] of [[i, 0], [i, SIZE - 1], [0, i], [SIZE - 1, i]]) if (!solid(x, y) && !open[y * SIZE + x]) { open[y * SIZE + x] = 1; waiting.push([x, y]); }
    while (waiting.length) {
      const [x, y] = waiting.pop();
      for (const [dx, dy] of NEAR) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inCanvas(nx, ny) || open[ny * SIZE + nx] || solid(nx, ny)) continue;
        open[ny * SIZE + nx] = 1;
        waiting.push([nx, ny]);
      }
    }
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!solid(x, y) && !open[y * SIZE + x]) inside[y * SIZE + x] = 1;
    // The thickened line took one dot from the inside all round: those dots belong to the hat too
    const rim = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (solid(x, y) || !wall[y * SIZE + x]) continue;
        if (NEAR.some(([dx, dy]) => inCanvas(x + dx, y + dy) && inside[(y + dy) * SIZE + x + dx])) rim.push(y * SIZE + x);
      }
    }
    rim.forEach((index) => { inside[index] = 1; });
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = at(x, y);
        const white = pixels[i + 3] === 255 && pixels[i] > 200 && pixels[i + 1] > 200 && pixels[i + 2] > 200;
        const blue = pixels[i + 3] === 255 && pixels[i + 2] > 100 && pixels[i] < 60 && pixels[i + 1] < 60;
        if (inside[y * SIZE + x] || white || blue) pixels.set(violet, i);
      }
    }
    lineBareEdges(pixels, onCat); // Where the line was open, the violet now ends on the wall: it gets its line there
  },

  // The witch's hat is red; the drawing shades its brim with a dark violet, which in strong colours became violet blots
  wizard(pixels) {
    const count = new Map();
    for (let i = 0; i < SIZE * SIZE * 4; i += 4) {
      if (pixels[i + 3] !== 255 || light(pixels, i) < 40) continue;
      const key = `${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`;
      count.set(key, (count.get(key) || 0) + 1);
    }
    const red = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    for (let i = 0; i < SIZE * SIZE * 4; i += 4) {
      if (pixels[i + 3] === 255 && pixels[i + 2] > 90 && pixels[i + 2] > pixels[i + 1] + 40 && pixels[i + 2] >= pixels[i] * 0.6) pixels.set(red, i);
    }
  },

  // The tip of the scarf lay on the corner of the smile
  zimowa(pixels) {
    pixels.fill(0, at(28, 32), at(28, 32) + 4);
  },

  // The beard begins right under the mouth; where it lay on the mouth itself it gives way, or the smile would be cut
  wiking(pixels, { onFace }) {
    for (let y = 26; y <= 33; y++) for (let x = 25; x <= 33; x++) if (onFace(x, y)) pixels.fill(0, at(x, y), at(x, y) + 4);
  },

  // Under the red band lay a row of pale pink: its soft shadow on the white cat, a light stripe on any other fur
  band(pixels) {
    for (let i = 0; i < SIZE * SIZE * 4; i += 4) if (pixels[i + 3] > 0 && light(pixels, i) > 150) pixels.fill(0, i, i + 4);
  },


  // The monocle came out as a ragged ring that hid half of the eye. It is drawn anew around the whole eye,
  // with glass one can see through, so the eye behind it blinks and sleeps like the other one
  gentelman(pixels) {
    for (let y = 26; y <= 36; y++) for (let x = 34; x <= 42; x++) pixels.fill(0, at(x, y), at(x, y) + 4);
    const gold = [236, 184, 62, 255];
    const shine = [255, 226, 130, 255];
    for (let x = 35; x <= 39; x++) { pixels.set(shine, at(x, 28)); pixels.set(gold, at(x, 33)); }
    for (let y = 29; y <= 32; y++) { pixels.set(y < 31 ? shine : gold, at(34, y)); pixels.set(gold, at(40, y)); }
    for (let y = 29; y <= 32; y++) for (let x = 35; x <= 39; x++) pixels.set([170, 215, 235, 60], at(x, y));
    for (const [x, y] of [[41, 33], [42, 34], [42, 35]]) pixels.set([190, 140, 40, 255], at(x, y)); // The start of its chain
    // The end of the monocle's chain hung under the cat as a few loose dots
    for (let y = 39; y < SIZE; y++) for (let x = 34; x < SIZE; x++) pixels.fill(0, at(x, y), at(x, y) + 4);
  }
};

const BLACK = [0, 0, 0];
const GONE = null;
/**
 * Single dots that an independent review of every outfit on every fur found wrong, at the place they have
 * in the finished picture: [x, y, colour], or GONE for a dot that does not belong to the outfit.
 */
const DOTS = {
  astronauta: [[24, 36, [120, 124, 140]], [52, 36, [120, 124, 140]], [24, 37, [150, 152, 165]], [25, 37, [236, 150, 90]], [26, 37, [236, 150, 90]]]
};

// Outfits that need more or fewer colours than the usual six
// The cowboy hat keeps its darker band and the mohawk its strands: with one brown and one magenta they were blank shapes
// So does the top hat its grey band. The wreath and the party hat are pastel in the drawing: their faint tints are their colours
const PALETTES = { kowboj: { near: 9 }, irokez: { near: 10 }, wianek: { pale: true, near: 12 },
  pirat: { cool: true }, impreza: { cool: true }, zimowa: { cool: true }, sluchawki: { cool: true } }; // Blue is their colour, not a shadow

/** Changes the picture of one outfit in place; onCat(x, y) tells where the cat itself is drawn, onFace(x, y) where its eyes and mouth can be */
function fixOutfit(id, pixels, onCat = () => false, onFace = () => false) {
  dropSpecks(pixels, id === 'katana' || id === 'wiking' ? 0 : 10); // Their scars are small on purpose
  if (id !== 'okulary') flatten(pixels, PALETTES[id]); // The glasses are drawn by hand in three colours already
  if (HAT_FIT[id]) {
    const fitted = resize(pixels, hatOf(id, pixels), ...HAT_FIT[id]);
    if (!fitted) throw new Error(`${id}: the enlarged hat does not fit on the canvas`);
    fitted.copy(pixels);
    lineBareEdges(pixels, onCat);
  }
  if (FIXES[id]) FIXES[id](pixels, { onCat, onFace });
  for (const [x, y, color] of DOTS[id] || []) {
    if (color) pixels.set([...color, 255], at(x, y));
    else pixels.fill(0, at(x, y), at(x, y) + 4);
  }
  return strengthen(pixels);
}

module.exports = { fixOutfit, pieces, resize, hatOf, HAT_FIT };
