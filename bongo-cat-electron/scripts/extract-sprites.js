// Converts the firmware's cat sprites (LVGL C arrays) to PNG files for the app window.
// Run after the firmware art changes: node scripts/extract-sprites.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FIRMWARE = path.join(__dirname, '..', '..');
const OUTPUT = path.join(__dirname, '..', 'renderer', 'sprites');
const SIZE = 64;

const SPRITES = [
  'animations/body/standardbody1',
  'animations/body/bodyeartwitch',
  ...['stock_face', 'happy_face', 'blink_face', 'sleepy_face'].map((name) => `animations/faces/${name}`),
  ...['twopawsup', 'leftpawdown', 'rightpawdown'].map((name) => `animations/paws/${name}`),
  'animations/table/table1',
  ...['left_click_effect', 'right_click_effect', 'sleepy1', 'sleepy2', 'sleepy3'].map((name) => `animations/effects/${name}`),
  // Furs; a missing face means that the cat keeps the stock one, as in the firmware
  ...['siamese', 'Cyber', 'Demon', 'orange', 'Dragon'].flatMap((fur) =>
    ['standardbody1', 'bodyeartwitch', 'stock_face', 'happy_face', 'blink_face', 'sleepy_face', 'twopawsup', 'leftpawdown', 'rightpawdown']
      .map((name) => `data/skins/${fur} cat/${name}`)
      .filter((sprite) => fs.existsSync(path.join(FIRMWARE, `${sprite}.c`)))),
  // Outfits
  ...['basebal_hat', 'wizard', 'wizard2', 'gentelman', 'katana', 'band', 'berserk', 'kratos', 'luffy', 'mario_hat', 'naruto_headband'].map((name) => `data/Elements/${name}`)
];

const bytesIn = (text) => (text.replace(/\/\*.*?\*\//g, '').match(/0x[0-9a-f]{2}/gi) || []).map(Number);

function readPixels(file) {
  const source = fs.readFileSync(file, 'utf8');
  const pixels = Buffer.alloc(SIZE * SIZE * 4);
  const count = SIZE * SIZE;

  // Outfits come in several colour depths; the 32-bit one is blue, green, red, alpha
  const deep = /#if LV_COLOR_DEPTH == 32([\s\S]*?)#endif/.exec(source);
  const bytes = bytesIn(deep ? deep[1] : source.slice(source.indexOf('_map[]'), source.indexOf('};')));
  if (bytes.length !== count * (deep ? 4 : 3)) throw new Error(`Unexpected amount of data in ${file}`);

  for (let i = 0; i < count; i++) {
    if (deep) {
      const [blue, green, red, alpha] = bytes.slice(i * 4, i * 4 + 4);
      pixels.set([red, green, blue, alpha], i * 4);
    } else {
      // RGB565 for all pixels, followed by one alpha byte per pixel
      const color = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
      const scale = (value, max) => Math.round((value * 255) / max);
      pixels.set([scale(color >> 11, 31), scale((color >> 5) & 63, 63), scale(color & 31, 31), bytes[count * 2 + i]], i * 4);
    }
  }
  return pixels;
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

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return ~crc >>> 0;
}

fs.mkdirSync(OUTPUT, { recursive: true });
for (const sprite of SPRITES) {
  const fur = /skins\/(\w+) cat/.exec(sprite);
  const name = fur ? `${fur[1].toLowerCase()}_${path.basename(sprite)}` : path.basename(sprite);
  fs.writeFileSync(path.join(OUTPUT, `${name}.png`), toPng(readPixels(path.join(FIRMWARE, `${sprite}.c`))));
}
console.log(`Wrote ${SPRITES.length} sprites to ${OUTPUT}`);
