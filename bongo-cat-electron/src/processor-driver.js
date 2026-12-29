const { execFile } = require('child_process');
const fs = require('fs');

// Windows gives a processor's temperature only to a system driver. The sensor library speaks to PawnIO
// (https://pawnio.eu), and the app brings that driver's official installer, unchanged, so that the user can
// install it with one click from the settings. Nothing is installed without that click.
const RESTART_NEEDED = 3010; // Windows' own code for "done, but the computer has to be started again"

class ProcessorDriver {
    /** run and exists replace the real installer and disk, for tests */
    constructor({ installer, run = execFile, exists = fs.existsSync }) {
        this.installer = installer;
        this.run = run;
        this.exists = exists;
        this.installing = null;
    }

    /** Whether the installer came with the app (it is not kept in the repository) */
    available() {
        return this.exists(this.installer);
    }

    /** Runs the driver's own installer and tells how it ended. A second click while it runs joins the first */
    install() {
        if (this.installing) return this.installing;
        if (!this.available()) return Promise.resolve({ ok: false, reason: 'missing' });
        this.installing = new Promise((resolve) => {
            const done = (error) => {
                const code = error ? error.code : 0;
                if (!error || code === RESTART_NEEDED) return resolve({ ok: true, restart: code === RESTART_NEEDED });
                // Started without administrator rights, Windows refuses to run an installer of a driver
                if (code === 'EACCES' || code === 'UNKNOWN' || /elevation/i.test(error.message)) return resolve({ ok: false, reason: 'rights' });
                resolve({ ok: false, reason: 'failed', code: typeof code === 'number' ? code : String(code || error.message).slice(0, 40) });
            };
            try { this.run(this.installer, ['-install'], { windowsHide: false }, done); } catch (error) { done(error); }
        }).finally(() => { this.installing = null; });
        return this.installing;
    }
}

module.exports = ProcessorDriver;
