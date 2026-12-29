/**
 * A live copy of the cat's 240x320 screen: same layout, colours and sprites as the firmware.
 */
const CAT_SPRITE_SIZE = 64;
const SCREEN = { width: 240, height: 320, catX: 4, catY: 82, barsCatY: 94, catScale: 4, left: 5, top: 5, line: 20 };
// A pet has finer dots than the cat and a picture of its own, laid over the cat's, which then shows only the keyboard
const PET = { width: 80, height: 76, x: 6, y: 69, barsY: 81, scale: 3 };
const PET_NAMES = ['smoczek', 'los'];
const PET_PARTS = ['standardbody1', 'bodyeartwitch', 'stock_face', 'happy_face', 'blink_face', 'sleepy_face', 'twopawsup', 'leftpawdown', 'rightpawdown'];
const PET_EFFECTS = ['sleepy1', 'sleepy2', 'sleepy3', 'left_click_effect', 'right_click_effect'];
const TAP_MS = 200;
// Cheering for a beaten record, with the same timing as the board: happy, both paws up, sparks on alternating
// sides, and a hop of two of the cat's dots every other pair of steps
const CHEER_MS = 2400;
const CHEER_STEP_MS = 150;
const CHEER_LIFT = 2;
const BLINK_MS = 200;
const TWITCH_MS = 500;

const DOT = 2;
const LETTER_WIDTH = 6 * DOT;

const SPRITES = {};
const SPRITE_NAMES = ['standardbody1', 'bodyeartwitch', 'stock_face', 'happy_face', 'blink_face', 'sleepy_face',
  'twopawsup', 'leftpawdown', 'rightpawdown', 'table1', 'left_click_effect', 'right_click_effect',
  'sleepy1', 'sleepy2', 'sleepy3', 'basebal_hat', 'wizard', 'wizard2', 'gentelman', 'katana', 'band',
  'berserk', 'kratos', 'luffy', 'mario_hat', 'naruto_headband',
  // The siamese cat has no blinking and sleeping face of its own, the orange one has no face at all
  ...['standardbody1', 'bodyeartwitch', 'twopawsup', 'leftpawdown', 'rightpawdown'].map((name) => `orange_${name}`),
  ...['standardbody1', 'bodyeartwitch', 'stock_face', 'happy_face', 'twopawsup', 'leftpawdown', 'rightpawdown'].map((name) => `siamese_${name}`),
  ...['cyber', 'demon', 'dragon'].flatMap((fur) => ['standardbody1', 'bodyeartwitch', 'stock_face', 'happy_face', 'blink_face', 'sleepy_face',
    'twopawsup', 'leftpawdown', 'rightpawdown'].map((name) => `${fur}_${name}`)),
  ...PET_NAMES.flatMap((pet) => PET_PARTS.map((name) => `pet_${pet}_${name}`)), ...PET_EFFECTS.map((name) => `pet_${name}`),
  // A pet's colour versions: the same parts, "pet_<pet>_<colour>_<part>"
  ...Object.entries(PET_COLORS).flatMap(([pet, colors]) => Object.keys(colors).flatMap((color) => PET_PARTS.map((name) => `pet_${pet}_${color}_${name}`)))];

/** The start of the names of a pet's pictures, in its own colours or in a colour version it has */
const petLook = (pet, color) => (color && Object.hasOwn(PET_COLORS, pet) && Object.hasOwn(PET_COLORS[pet], color) ? `pet_${pet}_${color}` : `pet_${pet}`);

// Name of the sprite and its file; a colon cannot be part of a file name
// An outfit's picture for the black furs is found the way a fur's own body is: under "<fur>_<name>"
const SPRITE_FILES = [...SPRITE_NAMES.map((name) => [name, REDRAWN_OUTFITS.includes(name) ? `redrawn_${name}` : name]), ...Object.keys(EXTRA_OUTFITS).map((name) => [name, name.replace(':', '_')]),
  ...DARK_OUTFITS.outfits.flatMap((name) => DARK_OUTFITS.furs.map((fur) => [`${fur}_${name}`, `${name.replace(':', '_')}_dark`]))];

const spritesReady = Promise.all(SPRITE_FILES.map(([name, file]) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = resolve;
  image.onerror = () => reject(new Error(`Missing sprite ${name}`));
  image.src = `sprites/${file}.png`;
  SPRITES[name] = image;
})));

// The sparks of fast typing are drawn in the colour of the texts, as the board does: their own pink turns into
// the colour of the keys on the screens these cats have. A sprite in one colour, made once for each colour
const isSpark = (name) => /_click_effect$/.test(name || '');
const tintedSprites = new Map();
function tinted(name, color) {
  const key = `${name} ${color}`;
  if (!tintedSprites.has(key)) {
    const sprite = SPRITES[name];
    const canvas = document.createElement('canvas');
    canvas.width = sprite.naturalWidth || sprite.width;
    canvas.height = sprite.naturalHeight || sprite.height;
    const context = canvas.getContext('2d');
    context.drawImage(sprite, 0, 0);
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    tintedSprites.set(key, canvas);
  }
  return tintedSprites.get(key);
}

// The board enlarges the cat's picture around its middle and takes every dot of the screen from the nearest dot of
// the picture. That puts the whole picture, with the wall and the desk behind the cat, half a dot (2 px) higher and
// more to the left than a plain enlargement would. Measured on the cat's own program run with its drawing library.
const zoomShift = (scale) => scale / 2;

/**
 * Where each dot of a picture begins on the board's screen, in px from where a plain enlargement would begin; one
 * more entry tells where the last dot ends. The board's drawing library (LVGL 8.3) walks through the picture in
 * steps of whole 1/256 dots and takes the nearest dot. For the cat's 4 times that puts everything 2 px up and left;
 * for the pets' 3 times the step is 85 instead of 85.33, which over a pet's 80 dots does not add up to a whole px
 * yet, so a pet lands 1 px up and left with all its dots 3 px. (A picture of 84 dots or more would get a 4 px dot.)
 */
function boardZoom(size, scale) {
  const middle = size / 2, step = Math.floor(65536 / (256 * scale));
  const dot = (px) => Math.floor(((px - middle * scale) * step + middle * 256 + 128) / 256);
  const starts = [];
  for (let px = -scale; starts.length <= size; px++) if (dot(px) >= starts.length) starts.push(px);
  return starts;
}

const petPicture = Object.assign(document.createElement('canvas'), { width: PET.width, height: PET.height });
const PET_COLUMNS = boardZoom(PET.width, PET.scale), PET_ROWS = boardZoom(PET.height, PET.scale);

/** Draws a small picture as the board enlarges it: columns and rows are what boardZoom gave for its width and height */
const stretched = document.createElement('canvas');
function drawEnlarged(context, picture, x, y, columns, rows) {
  const width = columns[picture.width] - columns[0];
  stretched.width = width;
  stretched.height = picture.height;
  const wide = stretched.getContext('2d');
  wide.imageSmoothingEnabled = false;
  for (let column = 0; column < picture.width; column++) {
    wide.drawImage(picture, column, 0, 1, picture.height, columns[column] - columns[0], 0, columns[column + 1] - columns[column], picture.height);
  }
  context.imageSmoothingEnabled = false;
  for (let row = 0; row < picture.height; row++) {
    context.drawImage(stretched, 0, row, width, 1, x + columns[0], y + rows[row], width, rows[row + 1] - rows[row]);
  }
}

/**
 * lift: dots by which everything but the keyboard is drawn higher (the cat hopping);
 * sparkColor: the colour the sparks of fast typing are drawn in, nothing for their own
 */
function drawSprites(context, x, y, scale, names, fur = 'stock', lift = 0, sparkColor = '') {
  context.imageSmoothingEnabled = false;
  const shift = zoomShift(scale), size = CAT_SPRITE_SIZE * scale;
  // What a hop lifts out of the cat's picture is gone on the board: the tip of a tall hat is cut off while hopping
  context.save();
  context.beginPath();
  context.rect(x - shift, y - shift, size, size);
  context.clip();
  for (const name of names) {
    const own = SPRITES[`${fur}_${name}`] ? `${fur}_${name}` : name;
    if (!SPRITES[own]) continue;
    const sprite = sparkColor && isSpark(name) ? tinted(own, sparkColor) : SPRITES[own];
    context.drawImage(sprite, x - shift, y - shift - (name === 'table1' ? 0 : lift * scale), size, size);
  }
  context.restore();
}

class CatScreen {
  constructor(canvas) {
    this.context = canvas.getContext('2d');
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.theme = 'dark'; // Or 'light'
    this.wall = ''; // The user's own colour of the wall, '' for the theme's
    this.desk = '';
    this.roomKnown = true; // Board programs before level 11 show the theme's own wall and desk
    this.bars = null; // Numbers for the bars, see bars-layout.js
    this.isOld = false; // The older board program has its own layout and no outfits
    this.pawsOverOutfit = true; // Board programs before level 7 drew the outfit over the paws
    this.content = { wpm: null, time: null, stats: [] }; // Its texts, null when switched off
    this.outfit = '';
    this.fur = 'stock';
    this.pet = ''; // A pet shown instead of the cat, '' for the cat
    this.petsKnown = true; // Board programs before level 8 show the cat whatever is chosen
    this.petColor = ''; // A colour version of the pet, '' for its own colours
    this.petColorsKnown = true; // Board programs before level 9 show a pet in its own colours
    this.awake = false; // The cat sleeps while it is not connected
    this.sleepMinutes = 5;
    this.lastActivity = Date.now();
    this.pawDown = null;
    this.happy = false;
    this.typing = false; // Between a tap and the rest after it: the board smiles only then
    this.sparks = false;
    this.blinking = false;
    this.twitching = false;
    this.snore = 0;
    this.cheerStart = 0; // When the cheering for a record began, 0 when there is none
    this.sparksKnown = true; // Board programs before level 13 wiped every spark before drawing it
    this.petSparksBig = true; // Board programs before level 15 gave a pet smaller sparks of its own

    setInterval(() => this.everySecond(), 1000);
    this.planBlink();
    this.planTwitch();
    spritesReady.then(() => this.draw());
  }

  update(changes) {
    if (changes.awake && !this.awake) this.lastActivity = Date.now();
    // The board counts the time to sleep from the moment it is told that the typing ended
    if (changes.typing === false && this.typing) this.lastActivity = Date.now();
    Object.assign(this, changes);
    this.draw();
  }

  tap(paw) {
    this.lastActivity = Date.now();
    this.pawDown = paw;
    this.typing = true;
    clearTimeout(this.pawTimer);
    this.pawTimer = setTimeout(() => {
      this.pawDown = null;
      this.draw();
    }, TAP_MS);
    this.draw();
  }

  /** The best typing speed of the day was beaten */
  cheer() {
    this.lastActivity = Date.now();
    this.cheerStart = Date.now();
    clearInterval(this.cheerTimer);
    this.cheerTimer = setInterval(() => {
      if (Date.now() - this.cheerStart >= CHEER_MS) {
        clearInterval(this.cheerTimer);
        this.cheerStart = 0;
      }
      this.draw();
    }, CHEER_STEP_MS);
    this.draw();
  }

  /** Which step of the cheering is on, or -1 */
  cheerStep() {
    return this.cheerStart && Date.now() - this.cheerStart < CHEER_MS ? Math.floor((Date.now() - this.cheerStart) / CHEER_STEP_MS) : -1;
  }

  /** How many dots the cat is up in the air; somebody who asked for calm pictures gets the cheering without the hopping */
  cheerLift() {
    const step = this.cheerStep();
    return step >= 0 && step % 4 < 2 && !this.calm.matches ? CHEER_LIFT : 0;
  }

  // The firmware's way of falling asleep: paws hide, eyes close, then it snores
  sleepStage() {
    if (!this.awake) return 4;
    const total = this.sleepMinutes * 60000;
    const [hide, close] = this.sleepMinutes <= 3 ? [0.25, 0.15] : this.sleepMinutes <= 10 ? [0.2, 0.1] : [0.15, 0.05];
    const hideMs = Math.min(60000, Math.max(5000, total * hide));
    const closeMs = Math.min(30000, Math.max(3000, total * close));
    const idle = Date.now() - this.lastActivity;
    if (idle > total) return 4;
    if (idle > total - closeMs) return 3;
    if (idle > total - closeMs - hideMs) return 2;
    return 1;
  }

  everySecond() {
    if (document.hidden) return;
    const stage = this.sleepStage();
    if (stage === 4 && !this.calm.matches) this.snore = (this.snore + 1) % 3;
    if (stage === 4 || stage !== this.drawnStage) this.draw();
  }

  planBlink() {
    setTimeout(() => {
      if (!document.hidden && !this.calm.matches && this.sleepStage() < 3) {
        this.blinking = true;
        this.draw();
        setTimeout(() => {
          this.blinking = false;
          this.draw();
        }, BLINK_MS);
      }
      this.planBlink();
    }, 3000 + Math.random() * 5000);
  }

  // The ear twitches now and then, asleep or awake
  planTwitch() {
    setTimeout(() => {
      if (!document.hidden && !this.calm.matches) {
        this.twitching = true;
        this.draw();
        setTimeout(() => {
          this.twitching = false;
          this.draw();
        }, TWITCH_MS);
      }
      this.planTwitch();
    }, 10000 + Math.random() * 20000);
  }

  /** What the animation shows now; the cat and a pet share it */
  pose() {
    const stage = this.sleepStage();
    this.drawnStage = stage;
    const cheering = this.cheerStep();
    if (cheering >= 0) {
      return { body: this.twitching ? 'bodyeartwitch' : 'standardbody1', face: 'happy_face', paws: 'twopawsup', effect: `${cheering % 2 ? 'right' : 'left'}_click_effect` };
    }
    return {
      body: this.twitching ? 'bodyeartwitch' : 'standardbody1',
      face: stage >= 3 ? 'sleepy_face' : this.blinking ? 'blink_face' : this.happy && this.typing ? 'happy_face' : 'stock_face',
      paws: this.pawDown ? `${this.pawDown}pawdown` : stage === 1 ? 'twopawsup' : null,
      effect: stage === 4 ? `sleepy${this.snore + 1}` : this.pawDown && this.sparks && this.sparksKnown ? `${this.pawDown}_click_effect` : null
    };
  }

  catLayers() {
    const { body, face, paws, effect } = this.pose();
    const outfit = this.isOld ? null : this.outfit;
    return [body, face, 'table1', ...(this.pawsOverOutfit ? [outfit, paws] : [paws, outfit]), effect];
  }

  /** Wall and desk; the edge of the desk is part of the cat's picture, except on the far left */
  drawRoom(fill, { wall, desk, ink }) {
    const { catX, barsCatY, catScale, width, height } = SCREEN;
    fill(0, 0, width, height, wall);
    // Left of the cat's picture the board draws the desk and its edge itself, where a plain enlargement would be
    const edge = barsCatY + deskRow(-1) * catScale;
    fill(0, edge, catX, height - edge, desk);
    fill(0, edge, catX, catScale, ink);
    // Under the cat the desk is part of the cat's picture and lies as that does
    const shift = zoomShift(catScale);
    for (let column = 0; column < 64; column++) {
      const top = barsCatY + deskRow(column) * catScale - shift;
      fill(catX + column * catScale - shift, barsCatY - shift, catScale, top - barsCatY + shift, wall);
      fill(catX + column * catScale - shift, top, catScale, height - top, desk);
    }
  }

  draw() {
    const { context } = this;
    const fill = (x, y, width, height, color) => {
      context.fillStyle = color;
      context.fillRect(x, y, width, height);
    };
    if (this.isOld) {
      this.drawOld(fill);
      return;
    }
    const theme = withRoom(BARS_THEMES[this.theme], this.roomKnown ? this.wall : '', this.roomKnown ? this.desk : '');
    this.drawRoom(fill, theme);
    if (this.pet && this.petsKnown) this.drawPet(theme.text);
    else drawSprites(context, SCREEN.catX, SCREEN.barsCatY, SCREEN.catScale, this.catLayers(), this.fur, this.cheerLift(), theme.text);
    if (this.awake && this.bars) drawBars(this.bars, theme, fill);
  }

  /** The pet moves as the cat would: the same faces, paws and effects, only its own pictures */
  drawPet(sparkColor) {
    const { context } = this;
    const look = petLook(this.pet, this.petColorsKnown ? this.petColor : '');
    const { body, face, paws, effect } = this.pose();
    // Of the cat's picture a pet keeps the keyboard and, on a board with a program of level 15 or newer, the cat's
    // own sparks of fast typing, under the pet. Before, a pet had smaller sparks of its own in its picture
    const catSparks = this.petSparksBig && isSpark(effect);
    drawSprites(context, SCREEN.catX, SCREEN.barsCatY, SCREEN.catScale, catSparks ? ['table1', effect] : ['table1'], 'stock', this.cheerLift(), sparkColor);
    // The parts are put together at the pet's own size, then enlarged the way the board enlarges them
    const picture = petPicture.getContext('2d');
    picture.clearRect(0, 0, PET.width, PET.height);
    for (const name of [`${look}_${body}`, `${look}_${face}`, paws && `${look}_${paws}`, effect && !catSparks && `pet_${effect}`]) {
      if (name && SPRITES[name]) picture.drawImage(isSpark(name) ? tinted(name, sparkColor) : SPRITES[name], 0, 0);
    }
    // The board moves the pet's whole picture: 4 px for each of the cat's dots
    drawEnlarged(context, petPicture, PET.x, PET.barsY - this.cheerLift() * SCREEN.catScale, PET_COLUMNS, PET_ROWS);
  }

  drawOld(fill) {
    const { context, content } = this;
    fill(0, 0, SCREEN.width, SCREEN.height, '#fff');
    drawSprites(context, SCREEN.catX, SCREEN.catY, SCREEN.catScale, this.catLayers());
    if (!this.awake) return;

    const write = (text, x, line) => drawText(text, x, SCREEN.top + 1 + line * SCREEN.line, DOT, '#000', fill);
    content.stats.forEach((text, index) => write(text, SCREEN.left, index));
    if (content.wpm !== null) write(content.wpm, SCREEN.left, 2); // Below CPU and RAM
    if (content.time !== null) write(content.time, SCREEN.width - SCREEN.left - content.time.length * LETTER_WIDTH + DOT, 0);
  }
}
