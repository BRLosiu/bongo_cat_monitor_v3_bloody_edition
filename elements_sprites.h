#ifndef ELEMENTS_SPRITES_H
#define ELEMENTS_SPRITES_H

// Include LVGL for image descriptor types
#ifdef __has_include
    #if __has_include("lvgl.h")
        #ifndef LV_LVGL_H_INCLUDE_SIMPLE
            #define LV_LVGL_H_INCLUDE_SIMPLE
        #endif
    #endif
#endif

#if defined(LV_LVGL_H_INCLUDE_SIMPLE)
    #include "lvgl.h"
#else
    #include "lvgl/lvgl.h"
#endif

// Elements (attire) image descriptors compiled from C sources
extern const lv_img_dsc_t band;
extern const lv_img_dsc_t basebal_hat;
extern const lv_img_dsc_t berserk;
extern const lv_img_dsc_t gentelman;
extern const lv_img_dsc_t katana;
extern const lv_img_dsc_t kratos;
extern const lv_img_dsc_t luffy;
extern const lv_img_dsc_t mario_hat;
extern const lv_img_dsc_t naruto_headband;
extern const lv_img_dsc_t wizard;
extern const lv_img_dsc_t wizard2;

#endif // ELEMENTS_SPRITES_H


