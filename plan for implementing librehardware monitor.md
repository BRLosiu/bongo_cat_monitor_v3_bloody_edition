## Plan for Implementing LibreHardwareMonitor (LHM)

### 0) Objectives and Scope
- Replace unreliable CPU/GPU temperature and GPU load collection with LibreHardwareMonitor (LHM) sensors via WMI.
- Keep CPU load and RAM usage accurate with minimal overhead, preferring LHM for CPU load if available.
- Remove SSD and NET metrics from our live pipeline as decided.
- Auto-start LHM when our Electron app launches; gracefully stop/leave running on quit (configurable).
- Maintain existing ESP32 protocol (`WPM`, `STATS_CONFIG`, `STATS_DATA`) but limit to: `cpu`, `cpu_temp`, `memory`, `gpu`, `gpu_temp`.
- Add robust health checks, caching, and smoothing for jitter-free display.

Success criteria:
- CPU temp and GPU temp show realistic values on AMD iGPU/NVIDIA/Intel.
- GPU load reflects activity (not stuck at 0%).
- No stalls or freezes introduced to animations or serial throughput.
- Stats update within 1–2 seconds with < 3% CPU overhead on Windows 11.

---

### 1) Current State Analysis (What we are replacing/retaining)

Files in play (summarized from codebase):
- `bongo-cat-electron/src/system-monitor.js`
  - Uses `systeminformation` for `currentLoad`, `mem`, `cpuTemperature`, `graphics`, plus many PowerShell fallbacks.
  - Tries to derive GPU load via several Windows counters and even LibreHardwareMonitor WMI fallback (limited reliability on AMD iGPU).
  - Contains now-unneeded code paths for storage/network: `fsSize`, `disksIO`, `networkStats`, `calculateNetworkSpeed`.
  - Emits `system-stats` (legacy) and `enhanced-stats` (rich object).

- `bongo-cat-electron/main.js`
  - Receives `enhanced-stats`, maps them into `STATS_CONFIG` + `STATS_DATA` for ESP32.
  - Animation/WPM logic is independent and should remain.

- `bongo-cat-electron/src/serial.js`
  - Dual-queue serial pacing, coalesces stats; this should remain.

- Renderer (`bongo-cat-electron/renderer/*`)
  - UI shows basic live values and settings; will need copy tweaks after SSD/NET removal.

- Firmware `bongo_cat_V2.ino`
  - Receives `WPM`, `ANIM:*`, `STATS_CONFIG`, `STATS_DATA`. No firmware changes required for this integration if we keep the same stat order.

Problems today (from logs/reports):
- CPU temp unreliable (often static, or 0/85C), GPU load 0% on AMD iGPU, GPU temp missing.
- Extra code to probe Windows counters creates overhead and noise without stable results.

What we retain:
- Event architecture and `enhanced-stats` emission.
- Serial pacing/coalescing and `STATS_*` protocol.
- `systeminformation` only as fallback when LHM is not available.

---

### 2) Target Architecture with LHM

Components:
- LHM process manager (auto-start/ensure-running) in the main process.
- LHM sensor reader (single WMI query per interval) → JSON parse → stat mapping.
- System monitor facade that prefers LHM values and falls back to `systeminformation` when necessary.

Data sources:
- CPU load: Prefer LHM sensor `CPU Total` (SensorType `Load`); fallback to `si.currentLoad()`.
- CPU temperature: LHM sensors (SensorType `Temperature`) choose first available from ["CPU Package", "Tctl", "Tdie", "CPU CCD#n", vendor-specific].
- Memory usage: `si.mem()` (simple and reliable). Optionally LHM memory sensors if available, but not required.
- GPU load: LHM `GPU Core` (SensorType `Load`).
- GPU temperature: LHM `GPU Core` (SensorType `Temperature`).

Update cadence:
- 1,000–2,000 ms interval (aligns with our current pacing). One WMI fetch per tick, filter in JS.

---

### 3) Packaging and Auto-Start Strategy (Windows)

Approach A (preferred): Bundle LHM with the app
- License: LibreHardwareMonitor is MIT; bundling is allowed. Include `LibreHardwareMonitor.exe` in Electron `extraResources` and unpack at runtime.
- Electron builder configuration (Windows):
  - `extraResources`: copy `LibreHardwareMonitor/` folder (exe + optional default config) into `resources`.
  - `asarUnpack`: include LHM directory if needed.

Auto-start behavior:
- On Electron app `ready`, check if `root/LibreHardwareMonitor` WMI namespace is responsive.
  - If not, spawn our bundled `LibreHardwareMonitor.exe` with `windowsHide: true` (no console window).
  - Wait up to ~3 seconds, then probe WMI again; log status.
  - If still unavailable, display a one-time UI notice to enable sensors (with a "Retry" button).

Shutdown behavior:
- Option 1 (default): Leave LHM running so other tools can use sensors and the user keeps monitoring.
- Option 2 (setting): If we started LHM, terminate it on app quit. Keep a PID and attempt a soft close.

Approach B (fallback): Require user-installed LHM
- If bundling is deferred, detect running LHM via WMI; if not present, guide the user to download from `[LibreHardwareMonitor GitHub](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor)` and enable “Run on Windows startup” + “Minimize on start”.

Configuration note:
- LHM remembers its UI state; we suggest enabling “Start Minimized”. If bundling, ship a default config once LHM starts (optional future improvement).

---

### 4) Sensor Acquisition Design

One-shot WMI pull (per interval):
PowerShell (concept):
```
Get-CimInstance -Namespace root/LibreHardwareMonitor -ClassName Sensor \
  | Select Name, SensorType, Hardware, Value \
  | ConvertTo-Json -Compress
```

Node execution:
- Use `child_process.execFile('powershell', ['-NoProfile','-Command', psScript], { windowsHide: true, timeout: 1500 })`.
- Parse JSON array; cache last-good values for each metric.

Mapping rules:
- CPU load: first sensor where `SensorType == 'Load'` and `Name -match 'CPU Total'`.
- CPU temp: first sensor where `SensorType == 'Temperature'` and `Name` in priority list: `CPU Package` → `Tctl` → `Tdie` → first `CPU` temp.
- GPU load: first sensor where `SensorType == 'Load'` and `Name -match 'GPU Core'` (select GPU#0 unless a user setting picks another).
- GPU temp: first sensor where `SensorType == 'Temperature'` and `Name -match 'GPU Core'`.
- Memory: `si.mem()` → `usage = used/total * 100`.

Smoothing/clamping:
- Apply EMA per metric: `ema = alpha*new + (1-alpha)*prev`, with `alpha ~ 0.3`.
- Clamp to `[0,100]` percent ranges.
- If a metric is missing in one tick, keep last-good up to N ticks before marking as `null`/`N/A`.

Error handling & health checks:
- If WMI query fails: mark `lhmAvailable = false`; use `systeminformation` fallback for CPU load & memory; temps/load for GPU become `null`/`0`.
- Maintain counters for consecutive failures; surface a subtle UI warning after, e.g., 5 consecutive failures.

---

### 5) Cleaning Legacy Implementation (Step-by-step)

Goal: Reduce noise/overhead and remove SSD/NET.

In `src/system-monitor.js`:
1. Remove/disable SSD/NET code paths:
   - Delete `calculateNetworkSpeed()` and any calls.
   - Remove `fsSize`/`disksIO` fetches and related caching.
   - Remove `networkStats` usage and fields from the emitted object.
2. Deprecate PowerShell/Performance Counter GPU methods:
   - Remove `getWindowsGpuUsage()`, `tryTaskManagerGpuUsage()`, `tryLibreHardwareMonitorGpu()` and related helper proxies.
   - Replace with a single LHM-first reader function (see Section 6).
3. Simplify CPU temp logic:
   - Remove WMI/WMIC/perf-counter-based temp estimators.
   - Use LHM temperature; fallback to `null` (no synthetic estimates).
4. Keep `systeminformation` only for CPU load + memory fallback.
5. Emit `enhanced-stats` with only: `{ cpu: { usage, temperature }, memory: { usage }, gpu: { usage, temperature }, system: { uptime, platform } }`.

In `main.js`:
6. Restrict default `currentStatsConfig` to: `['cpu','cpu_temp','memory','gpu','gpu_temp']`.
7. Ensure `sendEnhancedStatsToESP32()` maps only those 5 values and ignores SSD/NET.
8. Retain `WPM`/animation flow unchanged.

In renderer (`renderer/app.js`, `renderer/index.html`):
9. Remove UI mentions of SSD/NET and any counters related to them.
10. Optional: add a small LHM status indicator (Available / Fallback) for debugging.

Firmware (`bongo_cat_V2.ino`):
11. No changes required if we keep the same `STATS_CONFIG`/`STATS_DATA` ordering.

---

### 6) New Modules and Integration Points

6.1 LHM Process Manager (main process)
- `startLHMIfNeeded()`
  - Detect WMI namespace; if not present, spawn bundled LHM exe; recheck.
  - Record PID if we launched it; attach exit handler logging.
- `stopLHMIfWeStartedIt()` (optional)
  - On `before-quit`, if configured, terminate the child process.

6.2 LHM Sensor Reader (system monitor)
- `readLhmSensors()`
  - Executes the PowerShell one-shot command, returns parsed sensor array or throws.
- `mapLhmToStats(sensors)`
  - Implements the mapping rules, returns `{ cpu: { usage, temperature }, gpu: { usage, temperature } }`.

6.3 Facade: `collectStats()`
- Pseudocode:
```
try {
  const sensors = await readLhmSensors()
  const { cpu, gpu } = mapLhmToStats(sensors)
  const mem = await si.mem()
  return compose(cpu, gpu, mem)
} catch {
  // LHM down → fallback
  const cpuLoad = await si.currentLoad()
  const mem = await si.mem()
  return composeFallback(cpuLoad, mem)
}
```

---

### 7) Telemetry, Logging, and Config

Logging:
- Add a `stats.debug` config flag (from settings or env). When on, log:
  - LHM availability transitions.
  - Time-to-collect per interval.
  - First 1–2 samples per session per metric.

Configuration knobs:
- `useLhm: true` (allow disable for troubleshooting).
- `statsUpdateIntervalMs: 1000–2000`.
- `terminateLhmOnQuit: false` (default leave running).

---

### 8) QA & Validation Plan

Test matrix (Windows 11):
- Hardware:
  - AMD iGPU-only system (target case).
  - NVIDIA dGPU (with/without iGPU active).
  - Intel iGPU.

Scenarios:
1. LHM running from bundle; sensors available within 3s; values update every 1–2s.
2. LHM not running → app starts it → values populate; no UI flash/crash.
3. Kill LHM while app runs → fallback engaged (CPU load/mem only) → UI/ESP32 degrade gracefully.
4. GPU stress (e.g., a game) → GPU load rises above idle; temps elevate accordingly.
5. Idle desktop → low CPU/GPU load; temps stable.
6. App quit → LHM left running (default) or terminated if configured.

Acceptance metrics:
- CPU temp, GPU temp change appropriately with load within 3–5s.
- GPU load ≈ Windows Task Manager 3D engine utilization (±10–15%).
- No more than one PowerShell process per interval; execution < 1s typical.
- Serial queue length stable; no animation lag attributable to stats.

---

### 9) Rollback Plan
- Feature flag `useLhm = false` switches back to `systeminformation`-only mode.
- Keep old code behind a guarded path for one release; remove after validation.
- If bundling causes AV false positives, revert to Approach B (user-installed LHM).

---

### 10) Work Breakdown and Sequencing (Step-by-step)

1. Planning & scaffolding
   - Add feature flag and constants; prepare placeholders for LHM manager and reader.
2. Bundle LHM (or choose user-installed path for phase 1)
   - Add `extraResources` entry and confirm the exe is placed under `resources` at runtime.
3. Implement `startLHMIfNeeded()` and `stopLHMIfWeStartedIt()` in the main process
   - Add health probe for WMI namespace; add retry and logging.
4. Implement `readLhmSensors()` and `mapLhmToStats()` in `system-monitor`
   - One PowerShell call per tick; JSON parse; robust error handling & timeouts.
5. Implement EMA smoothing and clamping for CPU/GPU % and temps
   - Maintain per-metric state with last-good caching.
6. Prune legacy paths
   - Remove SSD/NET code and Windows performance counter GPU fallbacks.
7. Emit reduced `enhanced-stats` and update `main.js` mapping
   - Ensure `STATS_CONFIG` limited to 5 metrics; update `sendEnhancedStatsToESP32()` accordingly.
8. Renderer tweaks
   - Remove SSD/NET mentions; optional LHM status indicator.
9. QA pass per Section 8; adjust thresholds and labels
10. Documentation updates
   - Add troubleshooting: "If GPU temp or load is N/A, check LHM running status".

Indicative timeline (conservative):
- Day 1: Bundle + auto-start + health probe.
- Day 2: LHM reader + mapping + smoothing.
- Day 3: Cleanup legacy + wiring + renderer tweaks.
- Day 4: QA matrix + fixes.
- Day 5: Docs + release notes.

---

### 11) Risks & Mitigations
- LHM not launching under certain AV policies → Mitigation: user-installed mode guidance.
- Sensor naming variations across vendors → Mitigation: prioritized name lists + safe fallbacks.
- PowerShell availability/latency → Mitigation: small scripts, short timeouts, cache last-good.
- Packaging size increase → Mitigation: one exe ~small; acceptable for Windows-only feature.
- Conflicts with other monitoring tools → Mitigation: read-only WMI access; avoid exclusive handles.

---

### 12) Open Questions
- Do we want multi-GPU selection (e.g., dGPU vs iGPU) in settings?
- Should we leave LHM running on quit by default (recommended) or terminate it?
- Do we expose a quick diagnostic page for sensors (for user bug reports)?

---

This plan favors reliability on Windows (especially AMD iGPU) with minimal code complexity: one background monitor (LHM), one WMI pull per interval, and a simplified, robust stat set for the ESP32 display.


