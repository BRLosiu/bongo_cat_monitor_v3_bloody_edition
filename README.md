

##  Features

- **Real-time Typing Detection** - Cat types faster when you type faster
- **System Monitoring** - Displays CPU usage, RAM usage, and current time
- **WPM Tracking** - Shows your words per minute in real-time
- **Multiple Animations** - Various cute expressions and movements
- **Sleep Mode** - Cat goes to sleep when you're not active
- **Customizable Settings** - Adjust display preferences and behavior
- **Cross-Platform** - **🆕 Now available on Mac!** Windows and macOS support
- **Open Source** - Complete source code available
- **Easy Assembly** - No soldering required, around $10 to build

 





## 🛒 Hardware Requirements

You'll need an **ESP32 board with 2.4 inch TFT display**. I used this board:

**[ESP32-2432S028R 2.4" TFT Display Board](https://www.aliexpress.com/item/1005008176009397.html?spm=a2g0o.order_list.order_list_main.4.5abc1802ZwAPQo)**


## 🚀 Quick Start

### Option 1: Web Flasher (Recommended)
1. **Flash the ESP32**: Visit our [Web Flasher](https://vostoklabs.github.io/Bongo_Cat_v2_webflasher/)
2. **Connect your ESP32** board with 2.4 inch TFT display to your computer's USB port
3. **Click "Connect"** and select your ESP32 device
4. **Click "Install"** and wait for the process to complete

### Option 2: Arduino IDE
1. Open `bongo_cat.ino` in Arduino IDE
2. Install required libraries (see Configuration section)
3. Select your ESP32 board and upload

### Desktop Application Setup

#### 🍎 For Mac Users (unsigned build)
1. **Download** the latest `Bongo Cat*.dmg` 
2. **Open the DMG**, then drag `Bongo Cat.app` into `Applications`.
3. Because the app is unsigned, **right-click → Open** the first time to bypass Gatekeeper and grant keyboard accessibility permissions when prompted.
4. Launch the app and connect your ESP32.

#### 🪟 For Windows Users  
1. **Download** `Bongo Cat Setup*.exe`.
2. **Run the installer** (it will request administrator access so sensors and LibreHardwareMonitor work correctly).
3. Follow the guided installer, launch the app, and pair it with your ESP32.
4. Use the system tray icon to reach settings after installation.

#### 🐧 For Linux Users
1. **Download** the `Bongo Cat*.AppImage` .
2. Make it executable: `chmod +x Bongo\ Cat*.AppImage`.
3. Run it (`./Bongo\ Cat*.AppImage`). If hardware sensors or serial ports need elevated access, run with `sudo` or install an appropriate udev rule for your board.


##  Configuration

### TFT_eSPI Library Setup
The `User_Setup.h` file contains the display configuration for your specific ESP32 board:

```cpp
#define ESP32_2432S028R     // Enable this for the recommended board
#define TFT_MOSI 23
#define TFT_MISO 19
#define TFT_SCLK 18
#define TFT_CS   15
#define TFT_DC   2
#define TFT_RST  4
```

### LVGL Configuration
The `lv_conf.h` file configures the LVGL graphics library:
- Display resolution: 240x320 pixels
- Color depth: 16-bit
- Animation settings
- Memory allocation

### Required Arduino Libraries
- **TFT_eSPI** (configured with User_Setup.h)
- **LVGL** (version 8.x)
- **WiFi** (for time synchronization)

## 🔧 Development

### Building from Source
1. **Clone the repository**
   ```bash
   git clone https://github.com/your-username/bongo-cat-esp32.git
   ```

2. **ESP32 Firmware**
   - Open `bongo_cat.ino` in Arduino IDE
   - Ensure libraries are installed
   - Upload to your ESP32

3. **Desktop Application**
   ```bash
   cd bongo_cat_app
   pip install -r requirements_app.txt
   python main.py
   ```

### Creating Installers
- **Windows**: Use `installer.nsi` with NSIS
- **Executable**: Use `bongo_cat.spec` with PyInstaller



Customize your Bongo Cat experience:
- **Display Options**: Choose what information to show
- **Sleep Timer**: Set inactivity timeout
- **Animation Speed**: Adjust responsiveness
- **Connection Settings**: COM port configuration

## 🛠️ 3D Printing 

You can download and 3D print the standing case for this project. It contains .step, .stl and .3mf files available in the 3D printing folder of this repo or from MakerWorld.



## 📝 License

This project is licensed under the MIT License - see the [LICENSE.txt](LICENSE.txt) file for details.

## 🙏 Acknowledgments

- Original Bongo Cat meme creators




---


