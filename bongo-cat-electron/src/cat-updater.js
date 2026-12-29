const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const childProcess = require('child_process');

const PROGRAM = 'firmware.bin';
const ABOUT = 'firmware.json';
const FLASHER = path.join('flasher', 'cat-flasher.exe');
// What a cat with the factory division of its memory needs before the program fits: see flasher/parts/README.md
const PARTS = ['bootloader', 'partitions', 'otadata'];
const STAGES = ['connecting', 'boot', 'connected', 'backup', 'write', 'verify'];
// Why an update can fail, as the flasher names it. Only after "write" may the cat be left without a working program
const REASONS = ['busy', 'silent', 'chip', 'layout', 'small', 'file', 'read', 'write'];
const BACKUPS_KEPT = 3;
// A copy of the program alone, and a copy of a cat's whole memory made before its memory was divided anew
const BACKUP_NAMES = [/^kot-\d{4}-\d{2}-\d{2}-\d{6}\.bin$/, /^kot-\d{4}-\d{2}-\d{2}-\d{6}-cala-pamiec\.bin$/];

/**
 * One line of the flasher's output.
 * @returns {{ stage: string, done?: number, total?: number } | { ask: string } | { result: 'ok' } | { result: 'failed', reason: string } | null}
 */
function parseLine(line) {
    const words = String(line).trim().split(/\s+/);
    if (words[0] === 'STATE' && STAGES.includes(words[1])) {
        const [done, total] = [Number(words[2]), Number(words[3])];
        const counted = words.length === 4 && Number.isInteger(done) && Number.isInteger(total) && total > 0 && done >= 0 && done <= total;
        return counted ? { stage: words[1], done, total } : { stage: words[1] };
    }
    // A question the flasher wants answered before it goes on, in the same connection to the cat
    if (words[0] === 'ASK' && words[1] === 'prepare' && words.length === 2) return { ask: 'prepare' };
    if (words[0] === 'RESULT' && words[1] === 'ok') return { result: 'ok' };
    if (words[0] === 'RESULT' && words[1] === 'failed') return { result: 'failed', reason: REASONS.includes(words[2]) ? words[2] : 'unknown' };
    return null;
}

/**
 * Puts the program that came with the app onto the cat, by running the flasher (flasher/cat_flasher.py packed
 * into a program of its own). The flasher needs the cat's port for itself: disconnect before run().
 */
class CatUpdater {
    /**
     * @param {object} options
     * @param {string} options.dir where firmware.bin, firmware.json and flasher/ are
     * @param {string} options.dataDir the app's own folder: copies of the cat's previous programs and the log go here
     */
    constructor({ dir, dataDir, spawn = childProcess.spawn, now = () => new Date() }) {
        this.dir = dir;
        this.dataDir = dataDir;
        this.spawn = spawn;
        this.now = now;
        this.running = false;
    }

    /**
     * The program for the cat that this app brought with it.
     * @returns {{ level: number, name: string } | null} null when there is none, or nothing to write it with
     */
    bundled() {
        try {
            const about = JSON.parse(fs.readFileSync(path.join(this.dir, ABOUT), 'utf8'));
            const usable = Number.isInteger(about.level) && about.level > 0 && typeof about.md5 === 'string' &&
                fs.existsSync(path.join(this.dir, PROGRAM)) && fs.existsSync(path.join(this.dir, FLASHER));
            return usable ? { level: about.level, name: String(about.name || '') } : null;
        } catch {
            return null;
        }
    }

    /** Has the app a newer program than a cat of this level? A cat that did not tell its level is not offered anything */
    isNewerThan(level) {
        const bundled = this.bundled();
        return bundled !== null && Number.isInteger(level) && level > 0 && level < bundled.level;
    }

    /** The files are compared with what was noted when they were packed: a damaged one must never reach the cat */
    programIsWhole({ withParts = false } = {}) {
        try {
            const about = JSON.parse(fs.readFileSync(path.join(this.dir, ABOUT), 'utf8'));
            const isWhole = (file, { size, md5 }) => {
                const data = fs.readFileSync(path.join(this.dir, file));
                return data.length === size && crypto.createHash('md5').update(data).digest('hex') === md5;
            };
            return isWhole(PROGRAM, about) && (!withParts || PARTS.every((part) => isWhole(`${part}.bin`, about.parts[part])));
        } catch {
            return false;
        }
    }

    /**
     * @param {object} options
     * @param {string} options.port the cat's port, free for the flasher
     * @param {() => Promise<boolean> | boolean} [options.onAskPrepare] called when the cat still has the factory division
     *   of its memory and the program does not fit: true lets the flasher divide the memory anew (after copying all
     *   of it), false leaves the cat as it is and the result is { reason: 'layout' }. The flasher keeps its
     *   connection to the cat while it waits. Without this the answer is no
     * @param {(state: { stage: string, done?: number, total?: number }) => void} [options.onState]
     * @returns {Promise<{ success: boolean, reason?: string, backup?: string }>}
     */
    async run({ port, onAskPrepare = null, onState = () => {} }) {
        if (this.running) return { success: false, reason: 'running' };
        if (typeof port !== 'string' || !/^[\w./-]+$/.test(port)) return { success: false, reason: 'busy' };
        if (this.bundled() === null) return { success: false, reason: 'missing' };
        if (!this.programIsWhole()) return { success: false, reason: 'file' };
        // Damaged parts for a factory cat stop only the preparing: the flasher is then not given them and cannot ask
        const prepare = typeof onAskPrepare === 'function' && this.programIsWhole({ withParts: true });

        this.running = true;
        try {
            const backups = path.join(this.dataDir, 'cat-backups');
            fs.mkdirSync(backups, { recursive: true });
            const stamp = this.now().toISOString().replace(/T/, '-').replace(/:/g, '').slice(0, 17);
            const backup = path.join(backups, `kot-${stamp}.bin`);
            const whole = path.join(backups, `kot-${stamp}-cala-pamiec.bin`);
            const result = await this.runFlasher(['--port', port, '--program', path.join(this.dir, PROGRAM),
                '--backup', backup, '--log', path.join(this.dataDir, 'cat-update.log'),
                ...(prepare ? ['--ask-prepare', ...PARTS.flatMap((part) => [`--${part}`, path.join(this.dir, `${part}.bin`)]), '--full-backup', whole] : [])],
            onState, prepare ? onAskPrepare : null);
            // The flasher makes one of the two copies, whichever the cat needed
            const saved = [whole, backup].find((file) => fs.existsSync(file));
            if (saved) this.dropOldBackups(backups);
            return { ...result, ...(saved ? { backup: saved } : {}) };
        } finally {
            this.running = false;
        }
    }

    runFlasher(args, onState, onAskPrepare) {
        return new Promise((resolve) => {
            let child;
            try {
                child = this.spawn(path.join(this.dir, FLASHER), args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
            } catch (error) {
                console.error('The flasher did not start:', error.message);
                resolve({ success: false, reason: 'missing' });
                return;
            }
            let rest = '';
            let result = null;
            let wrote = false; // Whether writing began, for a flasher that dies without a word
            const read = (line) => {
                const said = parseLine(line);
                if (!said) return;
                if (said.result) { result = said; return; }
                if (result) return;
                if (said.ask) {
                    // Whatever goes wrong with the asking, the flasher gets an answer and does not wait in vain
                    Promise.resolve().then(() => (onAskPrepare ? onAskPrepare() : false)).catch(() => false)
                        .then((yes) => { try { child.stdin.write(yes === true ? 'yes\n' : 'no\n'); } catch (error) { console.warn('The flasher took no answer:', error.message); } });
                    return;
                }
                if (said.stage === 'write' || said.stage === 'verify') wrote = true;
                onState(said);
            };
            child.stdout.on('data', (data) => {
                const lines = (rest + data).split(/\r?\n/);
                rest = lines.pop();
                lines.forEach(read);
            });
            child.on('error', (error) => {
                console.error('The flasher did not start:', error.message);
                resolve({ success: false, reason: 'missing' });
            });
            child.on('close', (code) => {
                read(rest);
                if (result?.result === 'ok' && code === 0) resolve({ success: true });
                // It ended without saying why. If it had begun to write, the cat may need its program again
                else resolve({ success: false, reason: result?.reason || (wrote ? 'write' : 'unknown') });
            });
        });
    }

    /** Copies of earlier programs are kept, but not without end: the newest few of each kind */
    dropOldBackups(folder) {
        const files = fs.readdirSync(folder);
        for (const kind of BACKUP_NAMES) {
            for (const name of files.filter((file) => kind.test(file)).sort().slice(0, -BACKUPS_KEPT)) {
                try {
                    fs.unlinkSync(path.join(folder, name));
                } catch (error) {
                    console.warn('Could not remove an old copy of the cat\'s program:', error.message);
                }
            }
        }
    }
}

module.exports = { CatUpdater, parseLine, REASONS };
