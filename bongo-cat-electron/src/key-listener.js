// Listens to the keys of the whole system inside the app itself, through the uiohook-napi library (a keyboard hook of
// the system), and hands them on as { name, state }. No separate program takes part. The library used before kept
// one, WinKeyServer.exe, and antivirus programs took it away as a spy; the cat then stopped tapping without a word.

// The library gives the number of the key (its place on the keyboard). The app tells apart only the keys held with
// others, the two that take text back and "all the rest"; the other names are there for reading and for tests.
const KEY_NAMES = {
    0x000E: 'BACKSPACE', 0x0E53: 'DELETE', 0xEE53: 'DELETE',
    0x001D: 'LEFT CTRL', 0x0E1D: 'RIGHT CTRL', 0x0038: 'LEFT ALT', 0x0E38: 'RIGHT ALT',
    0x002A: 'LEFT SHIFT', 0x0036: 'RIGHT SHIFT', 0x0E5B: 'LEFT META', 0x0E5C: 'RIGHT META', 0x003A: 'CAPS LOCK',
    0x0039: 'SPACE', 0x001C: 'RETURN', 0x0E1C: 'RETURN', 0x000F: 'TAB', 0x0001: 'ESCAPE',
    0x001E: 'A', 0x0030: 'B', 0x002E: 'C', 0x0020: 'D', 0x0012: 'E', 0x0021: 'F', 0x0022: 'G', 0x0023: 'H', 0x0017: 'I',
    0x0024: 'J', 0x0025: 'K', 0x0026: 'L', 0x0032: 'M', 0x0031: 'N', 0x0018: 'O', 0x0019: 'P', 0x0010: 'Q', 0x0013: 'R',
    0x001F: 'S', 0x0014: 'T', 0x0016: 'U', 0x002F: 'V', 0x0011: 'W', 0x002D: 'X', 0x0015: 'Y', 0x002C: 'Z',
    0x000B: '0', 0x0002: '1', 0x0003: '2', 0x0004: '3', 0x0005: '4', 0x0006: '5', 0x0007: '6', 0x0008: '7', 0x0009: '8', 0x000A: '9'
};

/** The name of a key by its number; a key without a name of its own still gets one, so that it is counted */
function keyName(code) {
    return KEY_NAMES[code] || `KEY ${code}`;
}

class KeyListener {
    /**
     * Starts listening at once and throws when that is not possible (the library's file is gone, the system refused).
     * loadHook replaces the real library, for tests.
     */
    constructor(loadHook = () => require('uiohook-napi').uIOhook) {
        this.listeners = new Set();
        this.hook = loadHook();
        this.onDown = (event) => this.tell(event, 'DOWN');
        this.onUp = (event) => this.tell(event, 'UP');
        this.hook.on('keydown', this.onDown);
        this.hook.on('keyup', this.onUp);
        try {
            this.hook.start();
            this.started = true;
        } catch (error) {
            this.kill();
            throw error;
        }
    }

    tell(event, state) {
        const key = { name: keyName(event && event.keycode), state };
        for (const listener of this.listeners) listener(key);
    }

    addListener(listener) {
        this.listeners.add(listener);
    }

    removeListener(listener) {
        this.listeners.delete(listener);
    }

    /** Ends the listening; the app must do it before it quits, or the system hook keeps the app from ending */
    kill() {
        this.hook.off('keydown', this.onDown);
        this.hook.off('keyup', this.onUp);
        this.listeners.clear();
        if (!this.started) return;
        this.started = false;
        try { this.hook.stop(); } catch (error) { console.error('Stopping the keyboard hook failed:', error.message); }
    }
}

module.exports = { KeyListener, keyName, KEY_NAMES };
