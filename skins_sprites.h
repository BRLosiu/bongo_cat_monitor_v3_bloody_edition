#ifndef SKINS_SPRITES_H
#define SKINS_SPRITES_H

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

// Siamese skin assets
extern const lv_img_dsc_t orange_standardbody1;
extern const lv_img_dsc_t orange_bodyeartwitch;
extern const lv_img_dsc_t orange_leftpawdown;
extern const lv_img_dsc_t orange_rightpawdown;
extern const lv_img_dsc_t orange_twopawsup;

extern const lv_img_dsc_t dragon_standardbody1;
extern const lv_img_dsc_t dragon_bodyeartwitch;
extern const lv_img_dsc_t dragon_stock_face;
extern const lv_img_dsc_t dragon_happy_face;
extern const lv_img_dsc_t dragon_blink_face;
extern const lv_img_dsc_t dragon_sleepy_face;
extern const lv_img_dsc_t dragon_leftpawdown;
extern const lv_img_dsc_t dragon_rightpawdown;
extern const lv_img_dsc_t dragon_twopawsup;

extern const lv_img_dsc_t siamese_standardbody1;
extern const lv_img_dsc_t siamese_bodyeartwitch;
extern const lv_img_dsc_t siamese_stock_face;
extern const lv_img_dsc_t siamese_happy_face;
extern const lv_img_dsc_t siamese_leftpawdown;
extern const lv_img_dsc_t siamese_rightpawdown;
extern const lv_img_dsc_t siamese_twopawsup;

// Cyber cat skin assets
extern const lv_img_dsc_t cyber_standardbody1;
extern const lv_img_dsc_t cyber_bodyeartwitch;
extern const lv_img_dsc_t cyber_stock_face;
extern const lv_img_dsc_t cyber_happy_face;
extern const lv_img_dsc_t cyber_blink_face;
extern const lv_img_dsc_t cyber_sleepy_face;
extern const lv_img_dsc_t cyber_leftpawdown;
extern const lv_img_dsc_t cyber_rightpawdown;
extern const lv_img_dsc_t cyber_twopawsup;

// Demon cat skin assets
extern const lv_img_dsc_t demon_standardbody1;
extern const lv_img_dsc_t demon_bodyeartwitch;
extern const lv_img_dsc_t demon_stock_face;
extern const lv_img_dsc_t demon_happy_face;
extern const lv_img_dsc_t demon_blink_face;
extern const lv_img_dsc_t demon_sleepy_face;
extern const lv_img_dsc_t demon_leftpawdown;
extern const lv_img_dsc_t demon_rightpawdown;
extern const lv_img_dsc_t demon_twopawsup;

#endif // SKINS_SPRITES_H


