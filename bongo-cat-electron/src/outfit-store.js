const crypto = require('crypto');
const { PIXEL_BYTES } = require('./custom-outfit');

const MAX_OUTFITS = 24;
const PREFIX = 'custom:';

/**
 * The user's own outfits: { id, name, pixels }, pixels being 64x64 RGBA in base64.
 * In the appearance settings they are called "custom:<id>".
 */
class OutfitStore {
    constructor(store) {
        this.store = store; // Anything with get(key, default) and set(key, value)
    }

    list() {
        return this.store.get('outfits', []);
    }

    find(element) {
        if (!element?.startsWith(PREFIX)) return null;
        return this.list().find(({ id }) => PREFIX + id === element) || null;
    }

    /** Adds an outfit, or replaces the one with the same id. Returns what was saved. */
    save({ id, name, pixels }) {
        if (Buffer.from(String(pixels), 'base64').length !== PIXEL_BYTES) throw new Error('Obrazek ma zły rozmiar');
        const outfits = this.list();
        const index = outfits.findIndex((outfit) => outfit.id === id);
        if (index < 0 && outfits.length >= MAX_OUTFITS) throw new Error(`Zmieści się najwyżej ${MAX_OUTFITS} własnych strojów`);

        const outfit = {
            id: index < 0 ? crypto.randomBytes(4).toString('hex') : id,
            name: String(name || '').trim().slice(0, 30) || 'Własny strój',
            pixels
        };
        if (index < 0) outfits.push(outfit);
        else outfits[index] = outfit;
        this.store.set('outfits', outfits);
        return outfit;
    }

    remove(id) {
        this.store.set('outfits', this.list().filter((outfit) => outfit.id !== id));
    }
}

module.exports = { OutfitStore, PREFIX, MAX_OUTFITS };
