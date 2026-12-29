#include "bars_screen.h"

#include <initializer_list>
#include <string.h>

static const int SCREEN_W = 240, SCREEN_H = 320;
static const int CAT_TOP = 94, CAT_ZOOM = 4; // Where the cat's picture starts on this screen
static const int TOP_PART = 46;              // Clock and typing speed above, computer parts below

static lv_obj_t* room = nullptr;
static lv_obj_t* data_view = nullptr;
static BarsData shown;
static bool visible = false;
// The theme the user chose, and what is drawn: that theme with the user's own wall and desk, if any
static const bars::Theme* base = &bars::DARK;
static uint32_t own_wall = bars::NO_COLOR, own_desk = bars::NO_COLOR;
static bars::Theme drawn = bars::DARK;
static const bars::Theme* theme = &drawn;

static void applyRoom() {
    drawn = bars::withRoom(*base, own_wall, own_desk);
    // Everything on the screen lies on top of the room, and the numbers change their colours with the wall
    if (room) lv_obj_invalidate(room);
    if (data_view) lv_obj_invalidate(data_view);
}

static void fillOn(lv_event_t* event, int x, int y, int w, int h, uint32_t color) {
    lv_draw_ctx_t* context = lv_event_get_draw_ctx(event);
    const lv_area_t* origin = &lv_event_get_target(event)->coords;
    lv_area_t area;
    area.x1 = origin->x1 + x;
    area.y1 = origin->y1 + y;
    area.x2 = area.x1 + w - 1;
    area.y2 = area.y1 + h - 1;
    // The screen is drawn in narrow strips, so most rectangles are outside the current one
    if (area.y2 < context->clip_area->y1 || area.y1 > context->clip_area->y2) return;

    lv_draw_rect_dsc_t style;
    lv_draw_rect_dsc_init(&style);
    style.bg_color = lv_color_hex(color);
    lv_draw_rect(context, &style, &area);
}

static void drawRoom(lv_event_t* event) {
    // The cat's picture covers everything else
    const int edge = CAT_TOP + bars::deskRow(-1) * CAT_ZOOM;
    fillOn(event, 0, 0, SCREEN_W, CAT_TOP, theme->wall);
    fillOn(event, 0, CAT_TOP, CAT_ZOOM, edge - CAT_TOP, theme->wall);
    fillOn(event, 0, edge, CAT_ZOOM, CAT_ZOOM, theme->ink);
    fillOn(event, 0, edge + CAT_ZOOM, CAT_ZOOM, SCREEN_H - edge - CAT_ZOOM, theme->desk);
}

static void drawData(lv_event_t* event) {
    bars::draw(shown, *theme, [event](int x, int y, int w, int h, uint32_t color) { fillOn(event, x, y, w, h, color); });
}

static lv_obj_t* createView(lv_obj_t* screen, int height, lv_event_cb_t draw) {
    lv_obj_t* view = lv_obj_create(screen);
    lv_obj_remove_style_all(view);
    lv_obj_clear_flag(view, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(view, LV_OBJ_FLAG_HIDDEN);
    lv_obj_set_pos(view, 0, 0);
    lv_obj_set_size(view, SCREEN_W, height);
    lv_obj_add_event_cb(view, draw, LV_EVENT_DRAW_MAIN, nullptr);
    return view;
}

void barsScreenCreate(lv_obj_t* screen) {
    room = createView(screen, SCREEN_H, drawRoom);
    lv_obj_move_background(room);
    data_view = createView(screen, bars::HEIGHT, drawData);
}

void barsScreenShow(bool show) {
    visible = show;
    for (lv_obj_t* view : {room, data_view}) {
        if (show) lv_obj_clear_flag(view, LV_OBJ_FLAG_HIDDEN);
        else lv_obj_add_flag(view, LV_OBJ_FLAG_HIDDEN);
    }
    lv_obj_move_foreground(data_view); // Above the cat, so that no hat covers the numbers
}

bool barsScreenVisible() { return visible; }

void barsScreenSetLight(bool light) {
    base = light ? &bars::LIGHT : &bars::DARK;
    applyRoom();
}

bool barsScreenIsLight() { return base == &bars::LIGHT; }

void barsScreenSetRoom(uint32_t wall, uint32_t desk) {
    own_wall = wall;
    own_desk = desk;
    applyRoom();
}

uint32_t barsScreenTextColor() { return theme->text; }

void barsScreenUpdate(const BarsData& data) {
    const bool topChanged = data.hour != shown.hour || data.minute != shown.minute || data.wpm != shown.wpm ||
                            data.showTime != shown.showTime || data.showWpm != shown.showWpm || data.hours24 != shown.hours24 ||
                            data.top != shown.top || strcmp(data.typingLabel, shown.typingLabel) != 0 ||
                            strcmp(data.typingValue, shown.typingValue) != 0;
    const bool partsChanged = data.cpu != shown.cpu || data.cpuTemp != shown.cpuTemp || data.gpu != shown.gpu ||
                              data.gpuTemp != shown.gpuTemp || data.ram != shown.ram || data.keys != shown.keys ||
                              data.showTime != shown.showTime || data.showWpm != shown.showWpm;
    shown = data;
    if (!visible || !data_view) return;

    lv_area_t area = data_view->coords;
    // Without the clock and the typing number the bars stand at the very top, where those two otherwise are:
    // there is no upper and lower part then, and a change of a bar has to redraw all of it
    if (!data.showTime && !data.showWpm) {
        if (partsChanged) lv_obj_invalidate_area(data_view, &area);
        return;
    }
    if (!partsChanged) area.y2 = area.y1 + TOP_PART - 1;
    if (!topChanged) area.y1 += TOP_PART;
    if (topChanged || partsChanged) lv_obj_invalidate_area(data_view, &area);
}

void barsPaintRoom(lv_color_t* pixels, int size) {
    const lv_color_t wall = lv_color_hex(theme->wall), desk = lv_color_hex(theme->desk);
    for (int x = 0; x < size; ++x) {
        const int edge = bars::deskRow(x);
        for (int y = 0; y < size; ++y) pixels[y * size + x] = y < edge ? wall : desk;
    }
}
