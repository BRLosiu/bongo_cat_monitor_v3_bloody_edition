/**
 * Gives an outfit the flat look of the cat's own outfits (the straw hat, the red cap): a few clean, deep colours
 * and a black line, in place of the hundreds of shades a picture cut out of a soft drawing brings along.
 * The shades are what turned a dark hat with a white skull into a grey smudge.
 */
const SIZE = 64;
const NEAR8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const light = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

/** Colour in a space where equal steps look equally large; lightness counts less, so shades of one colour fall together */
function toLab([r, g, b]) {
  const linear = (v) => { const s = v / 255; return s > 0.04045 ? ((s + 0.055) / 1.055) ** 2.4 : s / 12.92; };
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const curve = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = curve((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const y = curve(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = curve((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [(116 * y - 16) * 0.55, 500 * (x - y), 200 * (y - z)];
}
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * The colour as the cat's screen needs it. That screen lifts every low value: a gold with some blue in it turns
 * beige there, a charcoal turns pale blue, while the pure red of the built-in cap stays strong. So a coloured
 * dot gets its hue at full strength, with nothing of the third colour mixed in, and a greyish one becomes
 * black, white or one of the plain greys the built-in outfits use.
 */
function strong([r, g, b], pale = false, cool = false) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const saturation = max === 0 ? 0 : (max - min) / max;
  // The drawing shades everything with a cool blue-violet. Unless it is clearly blue, such a dot is a grey shadow,
  // not a colour. For outfits made of pastel colours (pale) a faint tint already counts as the colour
  const blueViolet = max !== min && max === b && (r - g) / (max - min) > -0.67 && (r - g) / (max - min) < 0.83;
  if (saturation < (blueViolet && !cool ? 0.5 : pale ? 0.12 : 0.28)) {
    const brightness = light([r, g, b]);
    if (brightness < 78) return [0, 0, 0];
    if (brightness < 128) return [81, 78, 78];
    if (brightness < 205) return [158, 158, 158];
    if (brightness < 232) return [205, 205, 205];
    return [255, 255, 255];
  }
  let hue;
  if (max === r) hue = ((g - b) / (max - min) + 6) % 6;
  else if (max === g) hue = (b - r) / (max - min) + 2;
  else hue = (r - g) / (max - min) + 4;
  const value = max / 255;
  const top = Math.round(255 * (value > 0.78 ? 1 : value < 0.45 ? 0.5 : value));
  const part = Math.round(top * (1 - Math.abs((hue % 2) - 1))); // The middle one of the three; the lowest is 0
  return [[top, part, 0], [part, top, 0], [0, top, part], [0, part, top], [part, 0, top], [top, 0, part]][Math.floor(hue) % 6];
}

/**
 * Changes the picture in place. Fully opaque dots only; see-through ones are left alone.
 * most: how many colours it may keep besides black and white.
 * near: how alike two colours must be to become one. pale: the outfit is made of pastel colours.
 * cool: light blue is a colour of this outfit, not a shadow.
 */
function flatten(pixels, { most = 6, near = 17, pale = false, cool = false } = {}) {
  const dots = [];
  for (let index = 0; index < SIZE * SIZE; index++) if (pixels[index * 4 + 3] === 255) dots.push(index);
  const colorOf = (index) => [pixels[index * 4], pixels[index * 4 + 1], pixels[index * 4 + 2]];
  const BLACK = [0, 0, 0];
  const WHITE = [255, 255, 255];
  const fixed = new Map(); // dot -> black or white
  const groups = new Map(); // coarse colour -> { sum, count, dots }
  for (const index of dots) {
    const color = colorOf(index);
    if (light(color) < 40) { fixed.set(index, BLACK); continue; }
    if (Math.min(...color) > 222) { fixed.set(index, WHITE); continue; }
    const key = color.map((v) => v >> 4).join();
    const group = groups.get(key) || { sum: [0, 0, 0], count: 0, dots: [] };
    color.forEach((v, channel) => { group.sum[channel] += v; });
    group.count++;
    group.dots.push(index);
    groups.set(key, group);
  }
  let clusters = [...groups.values()];
  const mean = (cluster) => cluster.sum.map((v) => v / cluster.count);
  const join = (a, b) => ({ sum: a.sum.map((v, channel) => v + b.sum[channel]), count: a.count + b.count, dots: a.dots.concat(b.dots) });
  // The two closest colours become one, until what is left is clearly apart and few
  for (;;) {
    if (clusters.length < 2) break;
    let best = null;
    const labs = clusters.map((cluster) => toLab(mean(cluster)));
    for (let a = 0; a < clusters.length; a++) {
      for (let b = a + 1; b < clusters.length; b++) {
        const distance = apart(labs[a], labs[b]);
        if (!best || distance < best.distance) best = { distance, a, b };
      }
    }
    if (best.distance > near && clusters.length <= most) break;
    const joined = join(clusters[best.a], clusters[best.b]);
    clusters = clusters.filter((_, at) => at !== best.a && at !== best.b).concat([joined]);
  }
  // A colour with only a dot or two is a leftover of a soft edge: it joins the colour nearest to it
  const large = clusters.filter((cluster) => cluster.count >= 3);
  const small = clusters.filter((cluster) => cluster.count < 3);
  if (large.length > 0) {
    for (const cluster of small) {
      const lab = toLab(mean(cluster));
      const home = large.map((other, at) => [apart(lab, toLab(mean(other))), at]).sort((a, b) => a[0] - b[0])[0][1];
      large[home] = { ...large[home], dots: large[home].dots.concat(cluster.dots) }; // Its colour does not shift the large one's
    }
    clusters = large;
  }
  for (const cluster of clusters) {
    const color = strong(mean(cluster).map(Math.round), pale, cool);
    cluster.dots.forEach((index) => pixels.set(color, index * 4));
  }
  fixed.forEach((color, index) => pixels.set(color, index * 4));
  // A lone dot of a colour among others is noise, not a detail: it takes the colour most of its neighbours have
  for (let pass = 0; pass < 2; pass++) {
    const changes = [];
    for (const index of dots) {
      const x = index % SIZE;
      const y = (index - x) / SIZE;
      const own = colorOf(index).join();
      const around = new Map();
      let same = 0;
      for (const [dx, dy] of NEAR8) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        const next = ny * SIZE + nx;
        if (pixels[next * 4 + 3] !== 255) continue;
        const key = colorOf(next).join();
        if (key === own) same++;
        around.set(key, (around.get(key) || 0) + 1);
      }
      if (same > 0 || around.size === 0) continue;
      const [winner, votes] = [...around.entries()].sort((a, b) => b[1] - a[1])[0];
      if (votes >= 4) changes.push([index, winner.split(',').map(Number)]);
    }
    changes.forEach(([index, color]) => pixels.set(color, index * 4));
  }
  return pixels;
}

/** Every opaque dot of a finished picture in its strong colour: also the dots that were drawn in by hand */
function strengthen(pixels) {
  for (let i = 0; i < SIZE * SIZE * 4; i += 4) if (pixels[i + 3] === 255) pixels.set(strong([pixels[i], pixels[i + 1], pixels[i + 2]]), i);
  return pixels;
}

module.exports = { flatten, strong, strengthen };
