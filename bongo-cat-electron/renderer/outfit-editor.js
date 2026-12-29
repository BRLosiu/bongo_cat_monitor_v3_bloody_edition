/**
 * Fits a picture from the user's disk onto the cat and turns it into a 64x64 outfit.
 */
const OUTFIT_SIZE = 64;
const EDITOR_SCALE = 6;

/** Makes the plain background around the picture transparent, starting from the edges */
function clearBackground(image) {
  const { width, height, data } = image;
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((pixel) => pixel * 4);
  const [red, green, blue] = data.slice(corners[0], corners[0] + 3);
  const isBackground = (at) => data[at + 3] > 0 &&
    Math.abs(data[at] - red) + Math.abs(data[at + 1] - green) + Math.abs(data[at + 2] - blue) < 48;
  // Only when all corners look the same; otherwise the picture probably fills the whole area
  if (!corners.every((at) => data[at + 3] === 255 && isBackground(at))) return false;

  const waiting = [];
  for (let x = 0; x < width; x++) waiting.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) waiting.push(y * width, y * width + width - 1);
  while (waiting.length > 0) {
    const pixel = waiting.pop();
    if (!isBackground(pixel * 4)) continue;
    data[pixel * 4 + 3] = 0;
    const x = pixel % width;
    if (x > 0) waiting.push(pixel - 1);
    if (x < width - 1) waiting.push(pixel + 1);
    if (pixel >= width) waiting.push(pixel - width);
    if (pixel < width * (height - 1)) waiting.push(pixel + width);
  }
  return true;
}

/** The smallest rectangle with everything visible in it, or null for an empty picture */
function visiblePart({ width, height, data }) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 16) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

const toBase64 = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const fromBase64 = (text) => Uint8ClampedArray.from(atob(text), (character) => character.charCodeAt(0));

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function outfitToCanvas({ pixels }) {
  const canvas = makeCanvas(OUTFIT_SIZE, OUTFIT_SIZE);
  canvas.getContext('2d').putImageData(new ImageData(fromBase64(pixels), OUTFIT_SIZE, OUTFIT_SIZE), 0, 0);
  return canvas;
}

class OutfitEditor {
  /** onSave({ id, name, pixels }) returns an error text or nothing; onRemove(id) */
  constructor(dialog, { getFur, onSave, onRemove }) {
    this.dialog = dialog;
    this.getFur = getFur;
    this.onSave = onSave;
    this.onRemove = onRemove;
    this.find = (name) => dialog.querySelector(`[data-editor="${name}"]`);
    this.canvas = this.find('canvas');
    this.canvas.width = OUTFIT_SIZE * EDITOR_SCALE;
    this.canvas.height = 50 * EDITOR_SCALE; // Down to the cat's paws

    this.find('size').addEventListener('input', ({ target }) => this.resize(Number(target.value)));
    this.find('save').addEventListener('click', () => this.save());
    this.find('remove').addEventListener('click', () => this.remove());
    this.canvas.addEventListener('pointerdown', (event) => this.drag(event));
    this.canvas.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!step) return;
      event.preventDefault();
      this.move(this.x + step[0], this.y + step[1]);
    });
  }

  async openFile(file) {
    const bitmap = await createImageBitmap(file);
    // Big photos are made smaller first, which is plenty for 64 pixels
    const ratio = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = makeCanvas(Math.max(1, Math.round(bitmap.width * ratio)), Math.max(1, Math.round(bitmap.height * ratio)));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    if (clearBackground(image)) context.putImageData(image, 0, 0);
    const part = visiblePart(image);
    if (!part) throw new Error('Ten obrazek jest pusty.');

    // A picture already drawn on the cat's own grid keeps its place
    const isReady = bitmap.width === OUTFIT_SIZE && bitmap.height === OUTFIT_SIZE;
    if (isReady) {
      this.open({ source: canvas, size: OUTFIT_SIZE, x: 0, y: 0, name: file.name });
    } else {
      const source = makeCanvas(part.width, part.height);
      source.getContext('2d').drawImage(canvas, -part.left, -part.top);
      const size = Math.min(26, Math.max(part.width, part.height));
      this.open({ source, size, x: 41 - Math.round(size / 2), y: Math.max(0, 24 - size), name: file.name });
    }
  }

  openSaved(outfit) {
    this.open({ id: outfit.id, source: outfitToCanvas(outfit), size: OUTFIT_SIZE, x: 0, y: 0, name: outfit.name });
  }

  open({ id = null, source, size, x, y, name }) {
    Object.assign(this, { id, source, size, x, y });
    this.find('name').value = name.replace(/\.\w+$/, '').slice(0, 30);
    this.find('size').value = size;
    this.find('sizeRow').hidden = size === OUTFIT_SIZE;
    this.find('remove').hidden = id === null;
    this.find('error').textContent = '';
    this.dialog.showModal();
    this.draw();
    this.canvas.focus();
  }

  /** The longer side in cat pixels; the picture grows and shrinks around its middle */
  resize(size) {
    const before = this.box();
    this.size = size;
    const after = this.box();
    this.move(this.x + Math.round((before.width - after.width) / 2), this.y + Math.round((before.height - after.height) / 2));
  }

  box() {
    const ratio = this.size / Math.max(this.source.width, this.source.height);
    return { width: Math.max(1, Math.round(this.source.width * ratio)), height: Math.max(1, Math.round(this.source.height * ratio)) };
  }

  move(x, y) {
    const { width, height } = this.box();
    this.x = Math.min(OUTFIT_SIZE - 2, Math.max(2 - width, x));
    this.y = Math.min(OUTFIT_SIZE - 2, Math.max(2 - height, y));
    this.draw();
  }

  drag(event) {
    const pixel = this.canvas.getBoundingClientRect().width / OUTFIT_SIZE;
    const from = { x: this.x, y: this.y };
    this.canvas.setPointerCapture(event.pointerId);
    const onMove = (moved) => this.move(
      from.x + Math.round((moved.clientX - event.clientX) / pixel),
      from.y + Math.round((moved.clientY - event.clientY) / pixel));
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('lostpointercapture', () => this.canvas.removeEventListener('pointermove', onMove), { once: true });
  }

  /** The outfit as the cat gets it: 64x64, and with sharp edges when the picture was made smaller */
  render() {
    const canvas = makeCanvas(OUTFIT_SIZE, OUTFIT_SIZE);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const { width, height } = this.box();
    const isScaled = width !== this.source.width;
    // Pixel art saved in a larger size goes back to its own pixels
    context.imageSmoothingEnabled = isScaled && this.source.width % width !== 0;
    context.imageSmoothingQuality = 'high';
    context.drawImage(this.source, this.x, this.y, width, height);
    if (isScaled) {
      const image = context.getImageData(0, 0, OUTFIT_SIZE, OUTFIT_SIZE);
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] < 128 ? 0 : 255;
      context.putImageData(image, 0, 0);
    }
    return canvas;
  }

  draw() {
    const slider = this.find('size');
    slider.style.setProperty('--filled', `${((this.size - slider.min) / (slider.max - slider.min)) * 100}%`);
    const context = this.canvas.getContext('2d');
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    drawSprites(context, 0, 0, EDITOR_SCALE, ['standardbody1', 'stock_face', 'twopawsup'], this.getFur());
    context.drawImage(this.render(), 0, 0, OUTFIT_SIZE * EDITOR_SCALE, OUTFIT_SIZE * EDITOR_SCALE);
  }

  async save() {
    const image = this.render().getContext('2d').getImageData(0, 0, OUTFIT_SIZE, OUTFIT_SIZE);
    const error = !visiblePart(image) ? 'Na kocie nic nie widać. Przesuń obrazek.'
      : await this.onSave({ id: this.id, name: this.find('name').value, pixels: toBase64(image.data) });
    this.find('error').textContent = error || '';
    if (!error) this.dialog.close();
  }

  async remove() {
    await this.onRemove(this.id);
    this.dialog.close();
  }
}
