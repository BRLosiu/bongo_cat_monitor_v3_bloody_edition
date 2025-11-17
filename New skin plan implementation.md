Bongo Cat V2 — New Skin System Implementation Plan

## 1) Goals and initial scope (PoC-first)

- Implement elements (aka “attire”) as overlays on top of the existing stock cat without changing current animations or effects.
- Provide a minimal Electron UI to select an element and persist the choice across restarts (initially app-side; optionally device-side later).
- Validate the new LVGL v8 image arrays (in `data/Elements/` and `data/skins/`) against the working stock arrays and choose a safe compile/link strategy.
- Keep edits small, reversible, and aligned with current layering rules and typing effects behavior.


## 2) Current architecture overview (what we have now)

- Sprites are compiled-in and accessed via a static loader:
  - Sprite indices and accessors live in `v2_sprite_loader.h/.cpp`.
  - Stock sprites are directly included via `animations_sprites.h` and referenced by indices.
  - Legacy skin APIs in the loader are stubs (static-only mode).

- Layering and rendering:
  - Layers are defined and used by the sprite manager in `animations_sprites.h` and `bongo_cat_V2.ino`.
  - Rendering draws layers back-to-front in a loop.
  - Effects are only visible on FAST typing (per current behavior).

- Serial command protocol (Arduino side):
  - Electron app sends commands like `SPEED:`, `PAW_FRAME:`, `KEYPRESS_EFFECTS_ON`, `STATS_CONFIG:` etc.
  - The Arduino parses these in `handleSerialCommands()` and updates the sprite manager.

- Electron app:
  - `main.js` manages modules and IPC.
  - `src/settings.js` persists configuration via electron-store.
  - `renderer/index.html` and `renderer/app.js` drive the UI.


## 3) Validation: LVGL arrays and compile/link strategy

- The stock assets included in `animations/` compile cleanly because they use aggregate initialization compatible with C++ when included.
- The new element files (e.g., `data/Elements/band.c`) use LVGL v8 with designated initializers (e.g., `.header.cf = ...`). This is valid C, but not guaranteed to compile if included into a C++ translation unit.
- To avoid C++ designated-initializer issues, do not include the element `.c` files via headers. Instead:
  - Compile the element `.c` files as separate C compilation units (Arduino picks up `.c` files automatically).
  - Create a small header of `extern` declarations for the element descriptors so C++ code can link to them without including `.c`.
  - This matches how typical LVGL assets are integrated when mixing C/C++.

Outcome: We can keep the new LVGL v8 arrays as-is; no conversion needed. We will reference them via `extern` and link normally.


## 4) Elements (attire) PoC — firmware changes

Target: Add a new top overlay for elements without disturbing existing animations/effects.

4.1 Add an attire layer
- Update the layer enum to include an `LAYER_ATTIRE` just below `LAYER_EFFECTS` so effects remain on top (keeps click effects visible during FAST typing):
  - Order from back to front becomes: BODY, FACE, TABLE, PAWS, ATTIRE, EFFECTS.
  - Increase `NUM_LAYERS` by 1.
  - The render loop already iterates `0..NUM_LAYERS-1`, so it will draw the new layer automatically.
- Ensure `sprite_manager_init` leaves `ATTIRE` as `NULL` by default and do not change it inside animation state transitions.

4.2 Reference compiled element images safely
- Create `elements_sprites.h` (header-only) with `extern const lv_img_dsc_t ...;` for each element in `data/Elements/`.
- Keep element `.c` files as-is; they will compile as C and link in.
- Create a small `elements_registry.cpp/.h` that maps canonical element names (e.g., `"band"`, `"katana"`, `"wizard"`) to their `lv_img_dsc_t*`. This avoids symbol and file-name inconsistencies and provides a single lookup.
  - API:
    - `const lv_img_dsc_t* elements_get(const char* name);` (returns `nullptr` if not found)
    - `void elements_list(const char**& names, size_t& count);` (optional)

4.3 Serial commands for attire control
- Extend `handleSerialCommands()` with:
  - `ELEMENT:<name>` — set `current_sprites[LAYER_ATTIRE] = elements_get(name)`; if name unknown, print an error.
  - `ELEMENT:OFF` — clear attire (`current_sprites[LAYER_ATTIRE] = NULL`).
- Do not change any other behavior; keep effects logic intact so click effects remain above attire when active.

4.4 EEPROM persistence (Phase 2, optional for PoC)
- Extend the existing `settings` struct with a small fixed-field (e.g., `uint8_t element_id` or a fixed char array for the selected element name) and save/load alongside other settings when `SAVE_SETTINGS`/`LOAD_SETTINGS` are used.
- Add `SAVE_APPEARANCE`/`LOAD_APPEARANCE` commands or integrate into existing `SAVE_SETTINGS` path. For the PoC, prefer Electron-side persistence only (see §6) to minimize firmware churn.


## 5) Elements (attire) PoC — Electron app changes

5.1 Settings schema
- Extend `src/settings.js` electron-store schema with an `appearance` object:
  - `appearance: { skin: 'stock', element: '', rememberOnStartup: true }`
- Provide getters/setters: `getAppearance()`, `setAppearance(appearance)`.

5.2 IPC for appearance
- Add in `main.js` IPC handlers:
  - `apply-appearance` → forwards to `ESP32SerialManager.sendCommand('ELEMENT:<name>')` or `ELEMENT:OFF`.
  - `save-appearance` → persists to electron-store and optionally triggers `apply-appearance` if connected.
- Add preload bridge methods `applyAppearance(appearance)` and `saveAppearance(appearance)`.

5.3 UI (minimal)
- In `renderer/index.html`, add an "Appearance" section with:
  - A dropdown list of elements (static array initially: `band`, `katana`, `wizard`, `naruto_headband`, etc.).
  - A toggle to disable attire (sets `ELEMENT:OFF`).
- In `renderer/app.js`:
  - Wire UI events to `window.electronAPI.applyAppearance` and `saveAppearance`.
  - On `connection-change` when connected, read stored appearance and send the current element to the ESP32 if `rememberOnStartup` is true.

5.4 Persistence across restart (initial app-side)
- Store the selected element in electron-store. On next app start (and when the device connects), re-apply it via `ELEMENT:<name>`.
- This satisfies the persistence requirement without changing firmware yet. (Phase 2 covers device-side persistence if desired.)


## 6) Step-by-step implementation plan (sequenced)

Phase A — Discovery and compile validation (no behavioral changes)
1. Build the current project to confirm baseline compiles and runs.
2. Add `elements_sprites.h` with `extern` declarations for a small subset (start with `band`).
3. Build again to ensure the element `.c` files compile as C (no includes) and the sketch links successfully.

Phase B — Firmware attire layer and commands (PoC scope)
4. Add `LAYER_ATTIRE` to the enum and bump `NUM_LAYERS`.
5. Create `elements_registry.{h,cpp}` with a name→descriptor mapping for a first element (`band`).
6. In `handleSerialCommands()`, add parsing for `ELEMENT:<name>` and `ELEMENT:OFF` that set/clear `current_sprites[LAYER_ATTIRE]` via the registry.
7. Verify that animations do not override the attire layer (they shouldn’t; state changes touch body/face/paws/effects only). Confirm effects still draw above attire during FAST typing.

Phase C — Electron UI and persistence (PoC scope)
8. Extend `src/settings.js` with `appearance` schema and helper methods.
9. Add new IPC in `main.js`: `apply-appearance` and `save-appearance`.
10. Expose in `preload.js` as `applyAppearance` and `saveAppearance`.
11. Add a minimal "Appearance" section in `renderer/index.html` and wire in `renderer/app.js`.
12. On connect, load saved appearance and send `ELEMENT:<name>` to ESP32. Add a control to clear the element (`ELEMENT:OFF`).

Phase D — Expand elements and harden
13. Populate the `elements_registry` with all items in `data/Elements/` (name normalization: lowercase, replace spaces with underscores).
14. Add an optional `ELEMENT_LIST` command on ESP32 that prints available element names (from registry) to aid UI auto-population (nice-to-have).
15. QA pass: verify overlays, layering, and effects across typing states; ensure no regression in animation timing or state transitions.

Phase E — Optional device-side persistence
16. Extend the `settings` struct and `EEPROM` save/load to include the selected element.
17. Add serial commands (`SAVE_APPEARANCE`/`LOAD_APPEARANCE`) or piggyback on `SAVE_SETTINGS`.
18. On boot, apply stored element if present.


## 7) Naming, mapping, and layering rules

- Name normalization for elements: restrict to `[a-z0-9_]+` for serial commands (e.g., `"Basebal_hat.c" → "basebal_hat"`). Maintain a mapping table in `elements_registry`.
- Layering:
  - Keep effects as the top-most layer to preserve click effects visibility during FAST typing.
  - Attire is drawn above face/table/paws but below effects. This satisfies “top overlay” intent without altering effects behavior.


## 8) Testing and acceptance criteria

PoC acceptance:
- Selecting `band` in the Electron UI shows a visible overlay on the cat while typing/idle.
- FAST typing still shows click effects above the overlay; SLOW/NORMAL have no effects.
- Toggling element OFF removes the overlay.
- Choice persists across restarts (app-side) and is re-applied on next connection.

Regression checks:
- Idle progression, blinking, ear twitch, and typing modes work as before.
- No rendering order regressions; no significant FPS/latency regressions.
- Serial command queue remains stable (no flooding from UI changes).


## 9) Risk notes and mitigations

- Designated initializers in C vs. C++: Using separate compilation for `.c` assets plus `extern` avoids the C++ designated-initializer issue.
- Flash/RAM budget: Adding many compiled assets increases flash usage. Keep PoC minimal (start with 1–2 elements). Later, consider feature flags or conditional includes if needed.
- Palette/format: Some elements use `LV_IMG_CF_ALPHA_1BIT` (alpha-only). This will render with default color (usually black). If recolor is desired later, we can apply a draw descriptor recolor or regenerate assets.
- Protocol stability: New commands (`ELEMENT:*`) are low-risk and namespaced. They won’t collide with existing commands.


## 10) Concrete edit checklist (file-by-file)

Firmware (PoC scope):
- animations_sprites.h
  - Add `LAYER_ATTIRE` before `LAYER_EFFECTS` and bump `NUM_LAYERS`.
- bongo_cat_V2.ino
  - Leave rendering loop unchanged (it uses `NUM_LAYERS`).
  - In `sprite_manager_init`, ensure attire is `NULL`.
  - In `handleSerialCommands()`, add handlers for `ELEMENT:<name>` and `ELEMENT:OFF` to set/clear `current_sprites[LAYER_ATTIRE]`.
- elements_sprites.h (new)
  - `extern const lv_img_dsc_t band;` (start with one; expand later).
- elements_registry.h/.cpp (new)
  - Implement name→descriptor mapping and optional listing.

Electron (PoC scope):
- src/settings.js
  - Add `appearance` schema with defaults and helpers.
- main.js
  - Add IPC handlers `apply-appearance` and `save-appearance` that forward to serial.
- preload.js
  - Expose `applyAppearance` and `saveAppearance`.
- renderer/index.html and renderer/app.js
  - Add a simple UI to select an element (or OFF) and wire to the new APIs.
  - On connect, read saved appearance and apply.


## 11) Next phases (skins proper)

After the attire PoC is validated:
- Introduce skin variants (body, paws, faces) while reusing effects/table.
- Keep a per-sprite indirection (e.g., current skin→per-role sprite pointer) so switching a skin updates only affected roles.
- Reuse the same persistence/UI patterns: separate “Skin” and “Attire” selectors; enforce the independence described in the plan (“attire” overlays any skin).


— End —


