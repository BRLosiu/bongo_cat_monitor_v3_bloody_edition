const SIZE = 64;
const PIXEL_BYTES = SIZE * SIZE * 4;

function crc32(bytes) {
    let crc = ~0;
    for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    return ~crc >>> 0;
}

/** 64x64 RGBA to the board's own format: 16-bit colour with the high byte first, then opacity */
function toBoardPixels(rgba) {
    if (rgba.length !== PIXEL_BYTES) throw new Error(`Expected ${PIXEL_BYTES} bytes, got ${rgba.length}`);
    const pixels = Buffer.alloc(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
        const [red, green, blue, opacity] = rgba.subarray(i * 4, i * 4 + 4);
        const color = ((red >> 3) << 11) | ((green >> 2) << 5) | (blue >> 3);
        pixels.set([color >> 8, color & 255, opacity], i * 3);
    }
    return pixels;
}

/** Everything the board has to receive before it can show the outfit as ELEMENT:custom */
function toCommands(rgba) {
    const pixels = toBoardPixels(rgba);
    const rowBytes = SIZE * 3;
    return [
        'OUTFIT_BEGIN',
        ...Array.from({ length: SIZE }, (_, row) =>
            `OUTFIT:${row}:${pixels.subarray(row * rowBytes, (row + 1) * rowBytes).toString('base64')}`),
        `OUTFIT_END:${crc32(pixels).toString(16)}`
    ];
}

module.exports = { SIZE, PIXEL_BYTES, crc32, toBoardPixels, toCommands };
