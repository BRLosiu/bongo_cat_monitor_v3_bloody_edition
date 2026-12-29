const zlib = require('zlib');
const packed = require('./extra-outfits.json'); // Written by scripts/build-extra-outfits.js

const PREFIX = 'extra:';
const unpack = (data) => ({ pixels: zlib.inflateSync(Buffer.from(data, 'base64')).toString('base64') });

const DARK_FURS = packed.darkFurs || [];
const dark = packed.dark || {};

/**
 * Outfits drawn for this app. The board does not know them, so it gets their pixels
 * the same way as the user's own outfits. In the appearance settings they are "extra:<id>".
 * Some have a second picture for the black furs, where their black parts would not show.
 * @param {string} [fur] the fur the cat wears
 * @returns {{ pixels: string } | null} 64x64 RGBA in base64
 */
function findExtraOutfit(element, fur) {
    if (typeof element !== 'string' || !element.startsWith(PREFIX)) return null;
    const id = element.slice(PREFIX.length);
    if (!Object.hasOwn(packed.extra, id)) return null;
    return unpack(DARK_FURS.includes(fur) && Object.hasOwn(dark, id) ? dark[id] : packed.extra[id]);
}

/** Is this a choice of an outfit that the app has? */
const isExtraOutfit = (element) => typeof element === 'string' && element.startsWith(PREFIX) && Object.hasOwn(packed.extra, element.slice(PREFIX.length));

/**
 * Outfits the board has built in, for which the app has a newer picture.
 * They keep their old names in the settings; a board that can take pictures gets the new one.
 */
function findRedrawnOutfit(name) {
    return typeof name === 'string' && Object.hasOwn(packed.redrawn, name) ? unpack(packed.redrawn[name]) : null;
}

module.exports = { findExtraOutfit, findRedrawnOutfit, isExtraOutfit, PREFIX, EXTRA_IDS: Object.keys(packed.extra), REDRAWN_IDS: Object.keys(packed.redrawn), DARK_FURS, DARK_IDS: Object.keys(dark) };
