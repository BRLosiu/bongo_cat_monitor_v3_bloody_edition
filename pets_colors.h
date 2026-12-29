// Written by a tool from the colour versions in bongo-cat-electron/src/pet-colors.json - do not edit by hand.
// Colour versions of a pet. A version has no pictures of its own: while the pet is drawn, each of its own
// colours (PET_COLOR_FROM) is swapped for the version's colour in the same place of the list. Colours are RGB565.
#ifndef PETS_COLORS_H
#define PETS_COLORS_H
#include <stdint.h>

#define PET_COLOR_PARTS 8
// The pet that has colour versions
static const char* const PET_COLORS_FOR = "smoczek";
// skin, shade, light, belly, wing, wingShade, horn, hornLight
static const uint16_t PET_COLOR_FROM[PET_COLOR_PARTS] = { 0x0545, 0x0385, 0x4e84, 0x8f00, 0xf008, 0xb007, 0xfcc0, 0xfe80 };
typedef struct { const char* name; uint16_t to[PET_COLOR_PARTS]; } pet_color_t;
static const pet_color_t PET_COLORS[] = {
  { "ognisty", { 0xe943, 0xa083, 0xfb46, 0xfdcc, 0xfe40, 0xe400, 0xff54, 0xffff } },
  { "lodowy", { 0x049f, 0x02d7, 0x561f, 0xb79f, 0xfb16, 0xc190, 0xcf1f, 0xffff } },
  { "fioletowy", { 0xaa5f, 0x6916, 0xd45f, 0xfd9d, 0x06d9, 0x0493, 0xfe80, 0xff90 } },
  { "zloty", { 0xfdc0, 0xd380, 0xff0c, 0xffb7, 0xe8c6, 0xa045, 0xe71e, 0xffff } }
};
#define PET_COLOR_COUNT (sizeof(PET_COLORS) / sizeof(PET_COLORS[0]))

#endif // PETS_COLORS_H
