const HAPPY_WPM = 65;

/**
 * Speaks to cats with the older board program. It shows only CPU, RAM and WPM, and moves the
 * paws by itself at the speed it is given instead of following every key.
 */
class LegacyCat {
    constructor(send) {
        this.send = send;
        this.reset();
    }

    reset() {
        this.isTyping = false;
        this.isHappy = false;
    }

    showStats(stats) {
        this.send(`CPU:${Math.round(stats.cpu?.usage || 0)}`);
        this.send(`RAM:${Math.round(stats.memory?.usage || 0)}`);
    }

    showTyping(wpm) {
        if (wpm > 0) {
            this.isTyping = true;
            // From 500 ms between paw moves when typing slowly down to 30 ms at 200 WPM
            this.send(`SPEED:${Math.round(500 - (Math.min(wpm, 200) / 200) * 470)}`);
        } else if (this.isTyping) {
            this.isTyping = false;
            this.send('STOP');
            this.send('IDLE_START'); // Lets the cat fall asleep by itself
        }
        if (this.isHappy !== wpm >= HAPPY_WPM) {
            this.isHappy = !this.isHappy;
            this.send(this.isHappy ? 'STREAK_ON' : 'STREAK_OFF');
        }
    }
}

module.exports = LegacyCat;
