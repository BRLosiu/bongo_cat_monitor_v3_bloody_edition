const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const NOTHING = { cpuTemperature: null, gpuUsage: null, gpuTemperature: null };

/**
 * Keeps sensors.ps1 running and remembers what it reported last.
 * Whatever goes wrong with it, it is simply started again.
 */
class SensorReader {
    constructor({ libraryDir, spawnProcess = spawn, retryMs = 10000, silenceMs = 30000 }) {
        this.libraryDir = libraryDir;
        this.spawnProcess = spawnProcess;
        this.retryMs = retryMs;
        this.silenceMs = silenceMs;
        this.readings = NOTHING;
        this.child = null;
        this.stopped = true;
    }

    start() {
        if (!this.stopped) return;
        this.stopped = false;
        this.launch();
    }

    /** The script notices by itself when the app is gone, so this is only for stopping it earlier */
    stop() {
        this.stopped = true;
        clearTimeout(this.retryTimer);
        clearTimeout(this.silenceTimer);
        this.child?.kill();
    }

    /** Starts the script anew, for instance after a driver was installed: it finds out what is there only when starting */
    restart() {
        this.stop();
        this.readings = NOTHING;
        this.start();
    }

    /** Latest values; null for the ones that cannot be read */
    latest() {
        return this.readings;
    }

    launch() {
        // Passed as text because PowerShell cannot open files inside the packaged app
        const script = fs.readFileSync(path.join(__dirname, 'sensors.ps1'), 'utf8');
        const child = this.spawnProcess('powershell',
            ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
                windowsHide: true,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: { ...process.env, BONGO_APP_PID: String(process.pid), BONGO_SENSOR_LIBRARY: this.libraryDir }
            });
        this.child = child;
        this.expectNews();

        let unfinished = '';
        child.stdout.on('data', (data) => {
            const lines = (unfinished + data).split(/\r?\n/);
            unfinished = lines.pop();
            lines.filter(Boolean).forEach((line) => this.receive(line));
        });
        child.stderr.on('data', (data) => console.warn('Sensors:', String(data).slice(0, 300)));
        child.once('error', (error) => this.relaunchLater(child, error.message));
        child.once('exit', (code) => this.relaunchLater(child, `exit code ${code}`));
    }

    receive(line) {
        try {
            this.readings = { ...NOTHING, ...JSON.parse(line) };
            this.expectNews();
        } catch {
            console.warn('Sensors: unexpected output:', line.slice(0, 200));
        }
    }

    expectNews() {
        clearTimeout(this.silenceTimer);
        this.silenceTimer = setTimeout(() => {
            console.warn('Sensors went silent, starting them again');
            this.child?.kill();
        }, this.silenceMs);
        this.silenceTimer.unref?.();
    }

    relaunchLater(child, reason) {
        if (child !== this.child) return;
        this.child = null;
        this.readings = NOTHING; // Old values would look frozen on the cat's screen
        clearTimeout(this.silenceTimer);
        if (this.stopped) return;
        console.warn(`Sensors stopped (${reason}), trying again soon`);
        this.retryTimer = setTimeout(() => this.launch(), this.retryMs);
        this.retryTimer.unref?.();
    }
}

module.exports = SensorReader;
