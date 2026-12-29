/**
 * Puts the cat's program, as built from this project, where the app and the installer take it from:
 * build/cat-update/firmware.bin and firmware.json (its level, a name to show, its size and checksum),
 * and beside it what a cat with the factory division of memory needs first (flasher/parts, see the README there).
 * Run with: node scripts/pack-cat-program.js <built program .bin> [<name to show, the app's version by default>]
 * The program has to be built from the bongo_cat_V2.ino that is in the project now: its level is read from there.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [source, name] = process.argv.slice(2);
if (!source) throw new Error('Usage: node scripts/pack-cat-program.js <built program .bin>');
const program = fs.readFileSync(source);
if (program[0] !== 0xE9) throw new Error(`${source} is not a program for the cat`);
const sketch = fs.readFileSync(path.join(__dirname, '../../bongo_cat_V2.ino'), 'utf8');
const level = Number(/#define FIRMWARE_LEVEL (\d+)/.exec(sketch)[1]);
// The cat answers FIRMWARE:<level>; a program built from another sketch would say something else
if (!program.includes(Buffer.from('FIRMWARE:'))) throw new Error('The program does not answer FIRMWARE?');
const { version } = require('../package.json');
const target = path.join(__dirname, '../build/cat-update');
fs.mkdirSync(target, { recursive: true });
fs.writeFileSync(path.join(target, 'firmware.bin'), program);
const md5 = (data) => crypto.createHash('md5').update(data).digest('hex');
const parts = {};
for (const part of ['bootloader', 'partitions', 'otadata']) {
  const data = fs.readFileSync(path.join(__dirname, '../flasher/parts', `${part}.bin`));
  fs.writeFileSync(path.join(target, `${part}.bin`), data);
  parts[part] = { size: data.length, md5: md5(data) };
}
const about = { level, name: name || version.split('.').slice(0, 2).join('.'), size: program.length, md5: md5(program), parts };
fs.writeFileSync(path.join(target, 'firmware.json'), `${JSON.stringify(about, null, 1)}\n`);
console.log(`Packed the cat's program: level ${about.level}, name ${about.name}, ${about.size} bytes`);
