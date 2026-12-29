/**
 * Pets: animals the cat's screen can show instead of the cat. A pet is not a fur: it has its own shape,
 * so the cat's furs and outfits do not apply to it. Their pictures are built into the cat's program.
 */
const PETS = ['smoczek', 'los'];
const PETS_SINCE = 8; // The first program of the cat that knows pets
// Colour versions of a pet: the same shape in other colours. The cat's program swaps the colours itself
const colors = require('./pet-colors.json'); // The colour versions of the pets, also written into pets_colors.h for the board
const PET_COLORS = Object.fromEntries(Object.entries(colors).map(([pet, { versions }]) => [pet, Object.keys(versions)]));
const PET_COLORS_SINCE = 9; // The first program of the cat that knows them

/** @returns {string} the pet's name, or '' for the cat */
function normalizePet(pet) {
    const name = (pet || '').toString().trim().toLowerCase();
    return PETS.includes(name) ? name : '';
}

/** @returns {string} a colour version that some pet has, or '' for a pet's own colours. It is kept while another pet is shown */
function normalizePetColor(color) {
    const name = (color || '').toString().trim().toLowerCase();
    return Object.values(PET_COLORS).some((names) => names.includes(name)) ? name : '';
}

/** @returns {string} the colour version this pet is shown in, '' for its own colours */
function petColorFor(pet, color) {
    const name = normalizePetColor(color);
    return (PET_COLORS[normalizePet(pet)] || []).includes(name) ? name : '';
}

module.exports = { PETS, PETS_SINCE, PET_COLORS, PET_COLORS_SINCE, normalizePet, normalizePetColor, petColorFor };
