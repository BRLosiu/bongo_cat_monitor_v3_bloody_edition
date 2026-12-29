# What comes from other people

This project is under the MIT licence (see [LICENSE.txt](LICENSE.txt)). It stands on the work of others, and the
installer that is built from it carries some of that work inside. Each piece keeps its own licence.

## The project this edition is built on

- **Bongo Cat Monitor V2** by Vostok Labs, <https://github.com/vostoklabs/bongo_cat_monitorV2>, MIT.
  The cat's program, the cat's pictures, the original furs and outfits and the first version of the app come from there.

## Inside the installer

- **Electron** (with Chromium and Node.js), <https://www.electronjs.org>, MIT; Chromium and its parts under their own
  licences, which the installed app carries in `LICENSES.chromium.html`.
- **LibreHardwareMonitorLib** and **HidSharp**, <https://github.com/LibreHardwareMonitor/LibreHardwareMonitor>,
  Mozilla Public License 2.0 (HidSharp: Apache License 2.0). Used unchanged, for reading temperatures.
  Their source is at the address above.
- **The upload tool** (`cat-update/flasher/cat-flasher.exe`): the script `bongo-cat-electron/flasher/cat_flasher.py`
  of this repository, packed with PyInstaller together with:
  - **esptool**, <https://github.com/espressif/esptool>, GNU General Public License v2 or later;
  - **pyserial** (BSD-3-Clause), **cryptography** (Apache-2.0 or BSD-3-Clause), **bitstring**, **intelhex**,
    **reedsolo**, **PyYAML**, **click**, **rich** and Python itself, each under its own licence.

  Because esptool is part of it, the packed upload tool as a whole is distributed under the GNU General Public License
  v2 or later. Its complete source is the script named above plus the packages listed, all of which are public; it
  is built by `bongo-cat-electron/flasher/build.cmd`.
- **The start-up part of the cat's program** (`cat-update/bootloader.bin`, `partitions.bin`, `otadata.bin`):
  built from the ESP32 Arduino core and ESP-IDF by Espressif, <https://github.com/espressif/arduino-esp32>,
  Apache License 2.0 (the Arduino core's own files: LGPL 2.1).
- **Listening to the keys**: **uiohook-napi** by Alexander Drozdov, <https://github.com/SnosMe/uiohook-napi>, MIT.
  Its file `uiohook-napi.node` contains **libuiohook** by Alexander Barker, <https://github.com/kwhat/libuiohook>,
  GNU Lesser General Public License v3 or later. The file lies on its own in the installed app
  (`resources/app.asar.unpacked/node_modules/uiohook-napi/prebuilds/`), is loaded when the app starts and can be
  replaced with one you build yourself from the source that the package carries.
- Other Node packages used by the app: **serialport**, **systeminformation**, **electron-store**, **adm-zip**,
  **keypress**, **node-gyp-build** (all MIT) and **sharp** (Apache-2.0).

## Inside the cat's program

- **LVGL**, <https://lvgl.io>, MIT.
- **TFT_eSPI** by Bodmer, <https://github.com/Bodmer/TFT_eSPI>, FreeBSD licence with parts under MIT and BSD.
- **ESP32 Arduino core** and **ESP-IDF** by Espressif, Apache License 2.0 and LGPL 2.1.

## Names and characters

Some of the original outfits are named after characters from games, films and comics. Those names and characters
belong to their owners; this is a fan project with no ties to them.
