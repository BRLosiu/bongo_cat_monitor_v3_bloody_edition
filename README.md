# Bongo Cat Monitor V3 – Bloody Edition

A desk cat that types along with you. A small ESP32 board with a 2.4" screen shows a cat tapping on a keyboard whenever you
type, together with the clock, your typing speed and how busy your computer is. A desktop app feeds it.

This is a fan edition built on [Bongo Cat Monitor V2 by Vostok Labs](https://github.com/vostoklabs/bongo_cat_monitorV2).
The hardware, the idea, the cat and the original outfits are theirs; go there for the board, the case to print and the
story of the project. This edition reworks the app and the cat's program.

Polski opis: [README.pl.md](README.pl.md)

![The app](docs/screenshots/app-en.png)

## What is new in this edition

**The cat's screen**

- Clock, typing speed and the day's best on top, then bars for processor, graphics card and memory with temperatures.
- A dark and a light theme. The dark one was tuned with a camera pointed at a real screen: these panels turn almost
  every colour with some blue in it into the same bright blue, so the wall is pure black.
- Your own colours for the wall and the desk, from a list or any colour you like.

![What the cat's program draws](docs/screenshots/cat-screens.png)

**Animals and outfits**

- The cat in four furs, with 22 outfits: the original ones and eleven new ones.
- Your own outfits: drop in a picture, fit it on the cat, save it.
- Two pets that can sit in for the cat: a little dragon in five colours and a moose.

**Typing**

- Paws follow your keys. After five seconds of steady typing sparks fly, after ten the cat smiles.
- When you beat your best speed of the day, the cat hops.
- Statistics: average speed, keys, minutes, corrections, days in a row, all-time best, and the last seven days.
  The app counts key presses and time only. It never records what you type.
- The cat hides its paws, closes its eyes and snores after a time you choose, and the screen can dim.

**The app**

- A new window with a live picture of the cat's screen: what you see there is what the cat shows.
- Processor and graphics card temperatures.
- The cat's program is updated from the app, with a copy of the old one made first and every byte checked afterwards.
  A cat that still has the factory program can be prepared from the app too.
- Finds the cat by itself when you plug it in, starts with Windows if you like, lives next to the clock.
- Polish and English. The language follows the system and can be changed in the settings.

![More settings](docs/screenshots/settings-en.png)

## Getting it

1. Download `Bongo Cat Setup x.y.z.exe` from the Releases page of this repository and run it.
2. Plug the cat in. The app finds it.
3. If the app says the cat has an older program, click **Update the cat** and follow the window. When it asks,
   hold **BOOT** on the board, press **RESET** briefly and release BOOT.

The installer is not signed, so Windows asks before running it. The app asks for administrator rights: without them
Windows gives it neither the temperatures nor the keys pressed in other programs.

**The processor's temperature** needs one of two things: the [PawnIO](https://pawnio.eu) driver, or
[HWiNFO](https://www.hwinfo.com) running with its shared memory switched on. The app brings PawnIO's official
installer: when the driver is what is missing, *More settings* says so and a click on **Install the driver** runs
it. Nothing is installed without that click, and without it the cat shows everything else. The graphics card needs
nothing extra. Since 1.40.0 the app no longer loads the old WinRing0 driver, which has a known security hole
(CVE-2020-14979).

The keys are listened to inside the app itself, with no helper program beside it. Should an antivirus still get in
the way, the cat stops tapping and the app's window says so, with a button to check again.

Developed and tested on Windows 10 and 11 only. The build settings for macOS and Linux are still those of the
original project and have not been tried with this edition.

## Building it yourself

**The app** (Node.js 18 or newer):

```
cd bongo-cat-electron
npm install
npm test
```

To make the installer, three things that are not kept in this repository go into `bongo-cat-electron/build`:

- `build/LibreHardwareMonitor/` with these files from the
  [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) 0.9.6 release
  (`LibreHardwareMonitor.zip`): `LibreHardwareMonitorLib.dll`, `HidSharp.dll`, `BlackSharp.Core.dll`,
  `DiskInfoToolkit.dll`, `RAMSPDToolkit-NDD.dll`, `System.Buffers.dll`, `System.Memory.dll`,
  `System.Numerics.Vectors.dll`, `System.Runtime.CompilerServices.Unsafe.dll`;
- `build/PawnIO/PawnIO_setup.exe`, the official installer from <https://pawnio.eu>
  ([releases](https://github.com/namazso/PawnIO.Setup/releases)); without it the app only says where to get the driver;
- `build/cat-update/flasher/`, made by `flasher\build.cmd` with a Python that has `esptool` and `pyinstaller`.

Then `npx electron-builder --win --x64`.

**The cat's program** (the files in the root of this repository) builds with the Arduino IDE or `arduino-cli`:

- board *ESP32 Dev Module*, partition scheme *Huge APP (3MB No OTA/1MB SPIFFS)*, flash size 4 MB, flash mode QIO, 80 MHz;
- libraries LVGL 8.3.x and TFT_eSPI, with `lv_conf.h` and `User_Setup.h` from this repository.

`node bongo-cat-electron/scripts/pack-cat-program.js <built .bin> <name>` puts a built program where the app looks for it.

## Licence and thanks

MIT, like the original: see [LICENSE.txt](LICENSE.txt). What comes from other people and under which terms is listed in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Thanks to Vostok Labs for the project this stands on, and to whoever first drew a cat hitting bongos.
