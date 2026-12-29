#include "custom_outfit.h"

#include <mbedtls/base64.h>

static const int SIZE = 64;
static const size_t ROW_BYTES = SIZE * LV_IMG_PX_SIZE_ALPHA_BYTE;

static uint8_t pixels[SIZE * ROW_BYTES];
static uint64_t rows_received = 0;
static bool complete = false;
static lv_img_dsc_t picture;

static uint32_t crc32Of(const uint8_t* data, size_t length) {
    uint32_t crc = ~0u;
    for (size_t i = 0; i < length; ++i) {
        crc ^= data[i];
        for (int bit = 0; bit < 8; ++bit) crc = (crc >> 1) ^ (crc & 1 ? 0xEDB88320u : 0);
    }
    return ~crc;
}

void customOutfitBegin() {
    complete = false;
    rows_received = 0;
}

bool customOutfitRow(const String& text) {
    const int colon = text.indexOf(':');
    if (colon < 1 || complete) return false;
    const int row = text.substring(0, colon).toInt();
    if (row < 0 || row >= SIZE) return false;

    size_t written = 0;
    const char* encoded = text.c_str() + colon + 1;
    const int result = mbedtls_base64_decode(pixels + row * ROW_BYTES, ROW_BYTES, &written,
                                             (const unsigned char*)encoded, strlen(encoded));
    if (result != 0 || written != ROW_BYTES) return false;
    rows_received |= 1ULL << row;
    return true;
}

bool customOutfitEnd(const String& checksum) {
    complete = rows_received == ~0ULL && crc32Of(pixels, sizeof(pixels)) == strtoul(checksum.c_str(), nullptr, 16);
    return complete;
}

const lv_img_dsc_t* customOutfitGet() {
    if (!complete) return nullptr;
    picture.header.always_zero = 0;
    picture.header.cf = LV_IMG_CF_TRUE_COLOR_ALPHA;
    picture.header.w = SIZE;
    picture.header.h = SIZE;
    picture.data_size = sizeof(pixels);
    picture.data = pixels;
    return &picture;
}
