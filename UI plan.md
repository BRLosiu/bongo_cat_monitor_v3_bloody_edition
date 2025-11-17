# UI Modernization & Interaction Plan

## 1. Objectives
- Deliver a cohesive, professional desktop experience aligned with Fluent/Material heuristics.
- Reorganize information architecture so key workflows (connect device, monitor stats, adjust appearance) are obvious.
- Establish a reusable design system (tokens, components, states) to enable future features without visual drift.
- Provide immediate tactile feedback for brightness control and tighten real-time responsiveness across settings.

## 2. Current Assessment (Baseline 2025-11-16)
- Single-column card stack forces excessive scrolling and blends primary/secondary actions.
- Mixed theming (light cards vs. dark neon supporter sections) and ad hoc spacing lead to amateur feel.
- Native HTML inputs deliver inconsistent styling; typography scale is small, reducing readability.
- Modals/overlays use different spacing rules; supporter overlay lacks alignment with rest of UI.
- Brightness slider only updates label locally; hardware dimming triggers on full Apply, causing delayed feedback.

## 3. Target Experience Principles
1. **Clear Hierarchy** – Dedicated zones for Device, Live Metrics, Appearance, and Community; critical actions visible without scrolling.
2. **Consistency** – Shared palette, typography, spacing, and interaction states.
3. **Responsiveness** – Real-time feedback for sliders/toggles; animated changes respect reduced-motion settings.
4. **Accessibility** – WCAG AA contrast, keyboard navigation, focus states, reliable ARIA labeling.
5. **Delight with Restraint** – Supporter surfaces feel premium but cohesive; transitions subtle and purposeful.

## 4. Structural Layout Plan
- Adopt a two-column grid for desktop (`min-width: 1100px`):
  - **Primary Column (Left ~60%)**
    1. Global header with logo, connection status, and quick actions.
    2. `Device Connection` module with port list and state feedback.
    3. `Live Stats` module (WPM, time, enhanced stats summary).
    4. `Controls` shortcuts (Settings, quick toggles).
  - **Secondary Column (Right ~40%)**
    1. `Appearance` suite (skins, overlays, remember settings).
    2. Supporter highlight card with nested tiers preview.
    3. Contextual tips or release notes (optional).
- Collapse to single-column stack <1100px; re-order to maintain priority: header → Device → Stats → Controls → Appearance → Supporters.
- Introduce persistent footer hosting supporter ticker and status metadata; integrate overlay trigger within ticker for continuity.

## 5. Design System Foundations
1. **Tokens (`:root` CSS variables)**
   - Colors: `--surface-100`, `--surface-elevated`, `--accent`, `--accent-strong`, `--text-primary`, `--text-muted`, `--border-subtle`.
   - Typography: scale (12, 14, 16, 20, 24, 32) with corresponding line-heights.
   - Spacing: 4px base grid (`--space-xs`, `--space-sm`, … `--space-xl`).
   - Radii: `--radius-sm (6px)`, `--radius-md (12px)`, `--radius-lg (16px)`.
   - Shadows: low, medium, high elevation presets.
2. **Component Guidelines**
   - Buttons: primary, secondary, outline, destructive; shared height, icon alignment, pressed/disabled states.
   - Inputs: custom select, checkbox/switch, slider (with tooltip).
   - Cards: default + highlight variant (supporter).
   - Badges/chips: used for status indicators and selected stats.
3. **Docs** – Create system sheet inside repo (`renderer/docs/design-tokens.md`) capturing tokens + usage for future contributors.

## 6. Component Redesign Tasks
1. **Header**
   - Merge logo, subtitle, connection indicator, and quick port dropdown.
   - Provide inline toast area for transient messages (connection success/failure).
2. **Device Connection Module**
   - Use stepped layout: port select → Connect button cluster → status details.
   - Add inline help link for troubleshooting (links to README section).
3. **Live Stats**
   - Convert to responsive grid with masonry fallback; add icons and color-coded chips (CPU, GPU, etc.).
   - Display active enhanced stat count with quick access to Settings.
4. **Controls**
   - Replace plain button row with horizontal action list (icons + labels).
5. **Appearance**
   - Restructure into tabs or accordions:
     - `Skins`
     - `Elements`
     - `Preferences`
   - Provide preview thumbnail; show locked skins with tier badges and tooltip.
6. **Supporter Experience**
   - Use single supporter card with tier tabs; inside card show marquee when expanded.
   - Overlay inherits global surface styling, includes sticky header, search/filter.
7. **Settings Modal**
   - Implement multi-section side rail for navigation (Stats, Display, Sleep).
   - Add sticky footer with `Apply`, `Save`, `Reset`.
   - Section bodies use consistent 12/20 spacing rhythm and descriptive helper text.

## 7. Interaction Enhancements
1. **Brightness Slider**
   - On `input` event, throttle (50–100 ms) and call new IPC (`set-display-brightness-live`).
   - Disable slider or show offline tooltip when ESP32 disconnected.
   - Visual live feedback indicator (pulse dot) next to label when hardware acknowledges change.
2. **Stat Selection**
   - Animate tag addition/removal (opacity/scale) with reduced-motion respect.
   - Limit message (maximum 6) displayed inline with accessible status.
3. **Supporter Overlay**
   - Smooth open/close with fade/scale; ensure focus trap and ESC close.
4. **Global Feedback**
   - Implement toast system (top-right) for success/error/warning messages.

## 8. Accessibility & Compliance Checklist
- Ensure all interactive elements have focus-visible treatment and `aria-label` where needed.
- Validate color contrast using tokens; adjust supporter accents to meet AA (4.5:1 for body, 3:1 for large text).
- Provide keyboard navigation for toggling tabs, accordions, supporter overlay.
- Honour `prefers-reduced-motion` across supporter marquees and new transitions.

## 9. Implementation Phases & Steps
### Phase 0 – Prep (0.5 day)
1. Capture UI screenshots for comparison.
2. Create new branch `ui/modernization-plan`.
3. Set up stylelint/prettier config to enforce upcoming structure if needed.

### Phase 1 – Token & Base Styling (1–1.5 days)
1. Introduce `renderer/style/tokens.css` with root variables.
2. Refactor `style.css` imports to use tokens (colors, spacing, typography).
3. Standardize typography classes (e.g., `.heading-lg`, `.body-sm`).
4. Establish flex/grid utility helpers if needed.

### Phase 2 – Layout Scaffold (1.5 days)
1. Refactor `index.html` main structure into two-column layout wrappers (`app-main__grid`).
2. Update CSS to support responsive breakpoints and column collapse rules.
3. Relocate supporter ticker into footer component; ensure progressive enhancement.

### Phase 3 – Component Rebuild (3 days)
1. Header & Device module (HTML/CSS + JS updates for new structure).
2. Live Stats grid component with dynamic icon mapping.
3. Controls action list and associated event hooks.
4. Appearance suite:
   - Accordion/tab markup.
   - Skin preview card component.
   - Locked state badges.
5. Supporter card & overlay alignment with new styles.

### Phase 4 – Settings Modal & Interactions (2 days)
1. Rebuild modal markup with side rail navigation and sticky footer.
2. Implement section toggling logic in `app.js`.
3. Integrate toast/inline validation patterns.
4. Update stat selection UX (chips, counters).

### Phase 5 – Live Brightness & IPC Enhancements (1 day)
1. Add throttled slider handler (`requestAnimationFrame` or lodash throttle) in renderer.
2. Extend preload for `set-display-brightness-live`.
3. Update `main.js` to send immediate `BRIGHTNESS` commands with duplicate suppression.
4. Add acknowledgement handling (optional) to confirm updates and drive UI indicator.
5. Ensure `applyEnhancedSettings` still persists brightness when saving.

### Phase 6 – Polish & QA (1.5 days)
1. Run contrast and accessibility audit (Lighthouse, axe).
2. Verify reduced-motion compliance.
3. Cross-platform smoke test (Windows, macOS) for layout/responsive behavior.
4. Collect feedback from pilot users; iterate on spacing/wording.
5. Update documentation (`README`, `design-tokens.md`, release notes).

## 10. Dependencies & Risks
- **Serial Throughput**: Rapid brightness updates could overwhelm ESP32; incorporate debounce and confirm firmware tolerates quick commands.
- **Legacy Settings**: Ensure restructured UI still reads existing persisted settings; test migrations.
- **Regression Risk**: Large CSS refactor may impact hidden screens (e.g., disabled upload UI); include regression tests/screenshots.
- **User Habits**: Shifting layout may disorient existing users; surface onboarding tooltip or changelog on first launch post-update.

## 11. Validation & Sign-off
- Compare before/after screenshots against objectives.
- Verify usability: user can connect device, adjust brightness, switch skins, view supporters with minimal learning.
- Secure stakeholder approval before cutover and plan for quick patch if critical blockers discovered post-release.

