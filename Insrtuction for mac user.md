# Instructions for macOS Users

Follow these steps after downloading the unsigned `Bongo Cat*.dmg` produced by our GitHub Actions build.

## 1. Install the App
1. Double-click the downloaded `Bongo Cat*.dmg`.
2. Drag `Bongo Cat.app` into the `Applications` folder shortcut inside the DMG.
3. Eject the DMG once the copy completes.

## 2. First Launch (Unsigned App)
Because the DMG is unsigned, Gatekeeper blocks the first launch if you double-click it. Use this flow:
1. In Finder, open `Applications`, **right-click** `Bongo Cat.app`, and choose **Open**.
2. macOS shows an unidentified-developer warning. Click **Open** again. This whitelists the app for future launches.

## 3. Grant Permissions for Keyboard Monitoring
Bongo Cat needs Accessibility + Input Monitoring permission to watch keystrokes and animate paws accurately.

You’ll see prompts automatically the first time the app requests those privileges. If you skipped them, grant access manually:

### Accessibility
1. Open **System Settings → Privacy & Security → Accessibility**.
2. Click the **“+”** button, choose `Applications`, then select `Bongo Cat.app`. (If it already exists in the list, just enable the toggle.)
3. Quit and reopen Bongo Cat so macOS applies the change.

### Input Monitoring
1. Open **System Settings → Privacy & Security → Input Monitoring**.
2. Add `Bongo Cat.app`, or enable it if it’s already listed.
3. macOS asks to quit the app—accept the prompt, then reopen it.

> Without these permissions the app still launches, but keyboard-driven animations and WPM tracking stay disabled.

## 4. Optional Permissions
The mac build doesn’t bundle LibreHardwareMonitor, so no extra sensor access is required. If you want system notifications from the tray icon, allow **Notifications → Bongo Cat** the first time macOS prompts you.

## 5. Connect Your ESP32
1. Plug in the ESP32 running the Bongo Cat firmware.
2. In the desktop app, open **Settings → Connection**.
3. Choose the serial port (usually `/dev/cu.usbserial-*`) and click **Connect**.
4. Enable “Remember on startup” if you want the skin/overlay to persist between sessions.

## 6. Troubleshooting
- **App won’t open**: Repeat the **right-click → Open** flow once. After that, a normal double-click works.
- **Keyboard data missing**: Revisit the Accessibility/Input Monitoring toggles; turn them off/on and restart the app.
- **Serial port not listed**: Unplug/replug the ESP32, click **Refresh Ports**, and ensure you allowed any “Files and Folders” prompts macOS might show.
- **Removing the app**: Quit Bongo Cat, delete `/Applications/Bongo Cat.app`, and remove `~/Library/Application Support/Bongo Cat` if you want a clean reset.

Include this file with the DMG so macOS users know how to finish setup and grant the required permissions. Enjoy!

