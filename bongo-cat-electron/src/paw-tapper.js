const PAW_DOWN_COMMANDS = {
    LEFT_PAW: 'PAW_FRAME:0',
    RIGHT_PAW: 'PAW_FRAME:2'
};
const PAWS_UP_COMMAND = 'PAW_FRAME:1';
// "Nobody types: rest, and fall asleep when the time comes". PAW_IDLE, used before, only made the cat rest: its
// program lets it fall asleep by itself only after IDLE_START (or when the app is silent for 5 s, which it never
// is), so a cat with the app running never slept. Every program of the cat knows IDLE_START.
const IDLE_COMMAND = 'IDLE_START';

/**
 * Turns key taps into paw commands for the ESP32.
 * Only one "paws up" is ever pending, so fast typing does not cut short the newest tap.
 */
class PawTapper {
    constructor(send, upDelayMs = 200) {
        this.send = send;
        this.upDelayMs = upDelayMs;
        this.upTimer = null;
    }

    tap(paw) {
        const command = PAW_DOWN_COMMANDS[paw];
        if (!command) return;
        clearTimeout(this.upTimer);
        this.send(command);
        this.upTimer = setTimeout(() => this.send(PAWS_UP_COMMAND), this.upDelayMs);
    }

    idle() {
        clearTimeout(this.upTimer);
        this.send(IDLE_COMMAND);
    }
}

module.exports = PawTapper;
