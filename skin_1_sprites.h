#ifndef SKIN_1_SPRITES_H
#define SKIN_1_SPRITES_H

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

#ifndef LV_ATTRIBUTE_MEM_ALIGN
#define LV_ATTRIBUTE_MEM_ALIGN
#endif

extern const lv_img_dsc_t skin_1_standardbody1;
extern const lv_img_dsc_t skin_1_bodyeartwitch;
extern const lv_img_dsc_t skin_1_stock_face;
extern const lv_img_dsc_t skin_1_happy_face;
extern const lv_img_dsc_t skin_1_blink_face;
extern const lv_img_dsc_t skin_1_sleepy_face;
extern const lv_img_dsc_t skin_1_leftpawdown;
extern const lv_img_dsc_t skin_1_rightpawdown;
extern const lv_img_dsc_t skin_1_twopawsup;
extern const lv_img_dsc_t skin_1_left_click_effect;
extern const lv_img_dsc_t skin_1_right_click_effect;
extern const lv_img_dsc_t skin_1_sleepy1;
extern const lv_img_dsc_t skin_1_sleepy2;
extern const lv_img_dsc_t skin_1_sleepy3;
extern const lv_img_dsc_t skin_1_table1;

// skin_1 sprite array (matches sprite_paths order)
extern const lv_img_dsc_t* skin_1_sprites[15];

#endif // SKIN_1_SPRITES_H
