const { toCommands, crc32 } = require('./custom-outfit');

const ROWS_AT_ONCE = 8; // Fits in the board's receive buffer
const ATTEMPTS = 3;

/**
 * Sends the user's own outfit to the board and remembers which one is already there.
 */
class OutfitSender {
    constructor(serial) {
        this.serial = serial;
        this.onBoard = null;
    }

    /** The board keeps the outfit only until it restarts */
    reset() {
        this.onBoard = null;
    }

    async send(outfit) {
        const rgba = Buffer.from(outfit.pixels, 'base64');
        const key = crc32(rgba);
        if (this.onBoard === key) return;
        this.onBoard = null;

        const commands = toCommands(rgba);
        for (let attempt = 1; ; attempt++) {
            try {
                await this.sendOnce(commands);
                this.onBoard = key;
                return;
            } catch (error) {
                if (attempt === ATTEMPTS || !this.serial.getConnectionStatus().isConnected) throw error;
                console.warn('Sending the outfit again:', error.message);
            }
        }
    }

    async sendOnce(commands) {
        const rows = commands.slice(1, -1);
        await this.serial.sendCommand(commands[0], 'high');
        for (let start = 0; start < rows.length; start += ROWS_AT_ONCE) {
            const group = rows.slice(start, start + ROWS_AT_ONCE);
            const last = start + group.length - 1;
            const confirmed = this.serial.waitForResponse((line) => line === `OUTFIT_ROW:${last}`, 3000);
            await Promise.all([confirmed, ...group.map((command) => this.serial.sendCommand(command, 'high'))]);
        }
        const [answer] = await Promise.all([
            this.serial.waitForResponse((line) => line === 'OUTFIT_OK' || line === 'OUTFIT_FAILED', 3000),
            this.serial.sendCommand(commands.at(-1), 'high')
        ]);
        if (answer !== 'OUTFIT_OK') throw new Error('The board received a damaged picture');
    }
}

module.exports = OutfitSender;
