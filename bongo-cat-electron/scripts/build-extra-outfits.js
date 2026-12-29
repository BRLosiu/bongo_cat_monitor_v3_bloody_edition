/**
 * Turns the drawings in extra-outfits-art.js and the pictures in outfit-pictures into what the app needs:
 * pictures for the window, their names, and the pixels that are sent to the cat.
 * Run with: node scripts/build-extra-outfits.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { HATS, drawHat } = require('./extra-outfits-art');
const { fixOutfit } = require('./outfit-animation-fixes');

const SIZE = 64;
const ROOT = path.join(__dirname, '..');
const PICTURES = path.join(__dirname, 'outfit-pictures');
// Outfits the board has built in, shown here with a newer picture
// The app now offers only what the author of the cat's program drew: his outfits as the board draws them.
// The drawings and pictures of the other outfits stay here as an archive; to bring some back, list them below
const ENABLED_EXTRAS = [];
const REDRAWN = [];
// Outfits drawn on a template of the cat (scripts/template-outfits, put there by the cutting tool).
// They are taken dot for dot, with no fixing. "<id>_dark.png" is the same outfit for the black furs,
// with its black parts in a colour that shows there
const TEMPLATE_PICTURES = path.join(__dirname, 'template-outfits');
const TEMPLATE_OUTFITS = {
  pirat: 'Pirat', detektyw: 'Detektyw', kapelusz: 'Poszukiwacz przygód', rycerz: 'Rycerz', wedrowiec: 'Wędrowiec', wiking: 'Wiking',
  strazak: 'Strażak', kucharz: 'Kucharz', krol: 'Król', kroliczek: 'Króliczek', okulary: 'Okulary'
};
const DARK_FURS = ['cyber', 'demon'];

/** A 64x64 PNG written by toPng below, so without filters */
function readPicture(file) {
  const png = fs.readFileSync(file);
  const parts = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const rows = zlib.inflateSync(Buffer.concat(parts));
  const pixels = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    if (rows[y * (SIZE * 4 + 1)] !== 0) throw new Error(`${file}: filtered rows are not supported`);
    rows.copy(pixels, y * SIZE * 4, y * (SIZE * 4 + 1) + 1, (y + 1) * (SIZE * 4 + 1));
  }
  return pixels;
}

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function toPng(pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.set([8, 6], 8); // 8 bits per channel, RGBA
  const rows = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  for (let y = 0; y < SIZE; y++) pixels.copy(rows, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

// Pictures of outfits that are no longer drawn
for (const file of fs.readdirSync(path.join(ROOT, 'renderer/sprites'))) {
  const [, kind, id] = /^(extra|redrawn)_(.+)\.png$/.exec(file) || [];
  const isKept = kind === 'extra' ? ENABLED_EXTRAS.includes(id) || Object.hasOwn(TEMPLATE_OUTFITS, id.replace(/_dark$/, '')) : REDRAWN.includes(id);
  if (kind && !isKept) fs.unlinkSync(path.join(ROOT, 'renderer/sprites', file));
}

const cat = ['standardbody1', 'twopawsup'].map((name) => readPicture(path.join(ROOT, 'renderer/sprites', `${name}.png`)));
const onCat = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && cat.some((layer) => layer[(y * SIZE + x) * 4 + 3] > 127);

const faces = ['stock_face', 'happy_face', 'blink_face', 'sleepy_face'].map((name) => readPicture(path.join(ROOT, 'renderer/sprites', `${name}.png`)));
const onFace = (x, y) => faces.some((layer) => layer[(y * SIZE + x) * 4 + 3] > 0);

const pack = (pixels) => zlib.deflateSync(pixels, { level: 9 }).toString('base64');
const names = {};
const packed = { extra: {}, dark: {}, darkFurs: DARK_FURS, redrawn: {} };
for (const [id, name] of Object.entries(TEMPLATE_OUTFITS)) {
  const pixels = readPicture(path.join(TEMPLATE_PICTURES, `${id}.png`));
  fs.writeFileSync(path.join(ROOT, 'renderer/sprites', `extra_${id}.png`), toPng(pixels));
  names[`extra:${id}`] = name;
  packed.extra[id] = pack(pixels);
  const darkPicture = path.join(TEMPLATE_PICTURES, `${id}_dark.png`);
  const darkSprite = path.join(ROOT, 'renderer/sprites', `extra_${id}_dark.png`);
  if (fs.existsSync(darkPicture)) {
    const dark = readPicture(darkPicture);
    fs.writeFileSync(darkSprite, toPng(dark));
    packed.dark[id] = pack(dark);
  } else if (fs.existsSync(darkSprite)) fs.unlinkSync(darkSprite);
}
for (const [id, hat] of Object.entries(HATS).filter(([name]) => ENABLED_EXTRAS.includes(name) && !Object.hasOwn(TEMPLATE_OUTFITS, name))) {
  const picture = path.join(PICTURES, `${id}.png`);
  const pixels = fixOutfit(id, fs.existsSync(picture) ? readPicture(picture) : drawHat(hat), onCat, onFace);
  fs.writeFileSync(path.join(ROOT, 'renderer/sprites', `extra_${id}.png`), toPng(pixels));
  names[`extra:${id}`] = hat.name;
  packed.extra[id] = pack(pixels);
}
for (const id of REDRAWN) {
  const pixels = fixOutfit(id, readPicture(path.join(PICTURES, `${id}.png`)), onCat, onFace);
  fs.writeFileSync(path.join(ROOT, 'renderer/sprites', `redrawn_${id}.png`), toPng(pixels));
  packed.redrawn[id] = pack(pixels);
}
fs.writeFileSync(path.join(ROOT, 'renderer/extra-outfits.js'),
  `// Written by scripts/build-extra-outfits.js\nconst EXTRA_OUTFITS = ${JSON.stringify(names, null, 2)};\nconst REDRAWN_OUTFITS = ${JSON.stringify(REDRAWN)};\n`
  + `// Outfits with a second picture for the black furs: sprites/<file>_dark.png\nconst DARK_OUTFITS = ${JSON.stringify({ furs: DARK_FURS, outfits: Object.keys(packed.dark).map((id) => `extra:${id}`) })};\n`);
fs.writeFileSync(path.join(ROOT, 'src/extra-outfits.json'), `${JSON.stringify(packed, null, 1)}\n`);
console.log(`Wrote ${Object.keys(names).length} outfits and ${REDRAWN.length} redrawn ones`);
