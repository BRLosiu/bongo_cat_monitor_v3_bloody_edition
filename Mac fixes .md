# Mac Fixes Report

## Problem Summary
- **Global keyboard events fail on macOS builds.** The packaged Electron app depends on `node-global-key-listener`, which spawns a Swift helper binary (`MacKeyServer`). The bundle currently omits this binary (only `WinKeyServer.exe` and `X11KeyServer` exist), and the build packs the remaining module inside `app.asar`. As a result the helper cannot be executed, keystrokes never reach the renderer, and animations stay idle.
- **Required input-monitoring permissions are never requested.** The mac build lacks `NSInputMonitoringUsageDescription`/`NSAccessibilityUsageDescription` entries and provides no UX to guide users through System Settings. When the OS denies access, the app silently enters fallback mode.
- **System stats pipeline is Windows-only.** The main process still tries to launch LibreHardwareMonitor via PowerShell before falling back, even on macOS where the binary and WMI namespace do not exist. The fallback code catches the failure but yields empty metrics, so the renderer reports missing or stale system stats.

## Detailed Findings
1. `MacKeyServer` binary is missing from `node_modules/node-global-key-listener/bin` in the repository and in packaged artifacts, because the package was built on Windows and the mac helper was never compiled. The build configuration only unpacks `build/LibreHardwareMonitor/**`, leaving the helper sealed inside `app.asar`, which prevents `execFile` from launching it.
2. `MacKeyServer.start()` expects to `execFile(serverPath)` and, on failure, prompts for `chmod +x` using `sudo-prompt`. Without the binary on disk, the listener throws immediately and the keyboard monitor settles into fallback mode.
3. `package.json` and `entitlements.mac.plist` do not request input monitoring/accessibility privileges. macOS therefore blocks global keystroke capture, and the app provides no guidance to users about granting permissions.
4. `main.js` contains LHM integration routines that run PowerShell scripts and search for `LibreHardwareMonitor.exe`. These execute (and fail) on macOS, spamming logs and delaying stat updates. Although `system-monitor.js` disables LHM on non-Windows platforms, the residual PowerShell checks mean the mac build still depends on Windows-only tooling.

## Remediation Plan
1. **Restore the mac helper binary**
   - Build `MacKeyServer` on a mac host (`npm run compile-mac`) and commit the resulting binary under `node_modules/node-global-key-listener/bin/`.
   - Update `build.asarUnpack` to include `node_modules/node-global-key-listener/bin/**` so Electron extracts the helper outside the ASAR during packaging.
   - Add a CI/postinstall check that fails the build if `MacKeyServer` is missing or not executable.

2. **Add macOS permission prompts and UX**
   - Extend the mac build’s `Info.plist` with `NSInputMonitoringUsageDescription` and `NSAccessibilityUsageDescription`.
   - Detect permission errors from the keyboard monitor, emit a renderer event, and show a banner guiding users to enable **System Settings → Privacy & Security → Input Monitoring / Accessibility**.
   - Store a flag so the app rechecks and clears the warning once permission is granted.

3. **Isolate mac system statistics collection**
   - Skip all LibreHardwareMonitor startup checks when `process.platform !== 'win32'`; rely solely on `systeminformation` or the lightweight native fallback for mac metrics.
   - Ensure `getCurrentStats()` always returns CPU and memory data, and surface “Not available” for GPU/temperature metrics that macOS cannot provide.
   - Update renderer messaging to explain limitations instead of appearing broken.

4. **Harden release workflow**
   - During mac packaging tests, verify keystrokes animate the UI and stats update after granting permissions.
   - Add logging or diagnostics to help support staff confirm the helper binary path, permission status, and stat collectors at runtime.

Following these steps will restore keystroke tracking and reliable system stats for mac users while keeping the Windows flow unchanged.

