const lower = (value) => (value || '').toLowerCase();

/**
 * Find the port of the device the user connected to before.
 * The port name can change with the USB socket, so the device's USB identity is checked too.
 */
function findRememberedPort(ports, remembered) {
    if (!remembered?.path) return null;

    const samePath = ports.find((port) => port.path === remembered.path);
    if (!remembered.vendorId || !remembered.productId) {
        return samePath || null;
    }

    const sameModel = ports.filter((port) =>
        lower(port.vendorId) === lower(remembered.vendorId) &&
        lower(port.productId) === lower(remembered.productId));

    if (sameModel.includes(samePath)) return samePath;

    const exact = remembered.serialNumber &&
        sameModel.find((port) => port.serialNumber === remembered.serialNumber);
    if (exact) return exact;

    return sameModel.length === 1 ? sameModel[0] : null;
}

/**
 * Connects to the remembered device whenever it is available.
 * All connection attempts, automatic and manual, go through here one at a time.
 */
class AutoConnector {
    constructor({ serial, getOptions = () => ({}), getRemembered, remember, onConnecting = () => {}, intervalMs = 3000 }) {
        this.serial = serial;
        this.getOptions = getOptions;
        this.getRemembered = getRemembered;
        this.remember = remember;
        this.onConnecting = onConnecting;
        this.intervalMs = intervalMs;
        this.timer = null;
        this.paused = false;
        this.current = Promise.resolve();
        this.pending = 0;
        this.silentPorts = new Set();
    }

    start() {
        if (this.timer) return;
        this.timer = setInterval(() => this.tick(), this.intervalMs);
        this.tick();
    }

    stop() {
        clearInterval(this.timer);
        this.timer = null;
        this.paused = true;
    }

    async tick() {
        if (this.paused || this.pending > 0 || this.serial.getConnectionStatus().isConnected) return;

        try {
            await this.runExclusive(async () => {
                const ports = await this.serial.getAvailablePorts();
                this.silentPorts.forEach((path) => {
                    if (!ports.some((port) => port.path === path)) this.silentPorts.delete(path);
                });
                const remembered = this.getRemembered();
                const port = findRememberedPort(ports, remembered);
                if (port && !this.paused && !this.silentPorts.has(port.path)) {
                    await this.openAutomatically(port, remembered);
                }
            });
        } catch (error) {
            console.warn('Automatic connection failed, will try again:', error.message);
        }
    }

    /**
     * The port found may belong to another gadget with the same USB chip, so it has to answer
     * like the cat does. Opening a port restarts many gadgets, so a silent one is not asked
     * again until it is plugged in anew, unless it is exactly the remembered device.
     */
    async openAutomatically(port, remembered) {
        try {
            await this.open(port, { requireResponse: true });
        } catch (error) {
            const isRemembered = port.path === remembered.path &&
                (!remembered.serialNumber || port.serialNumber === remembered.serialNumber);
            if (error.code === 'NO_RESPONSE' && !isRemembered) this.silentPorts.add(port.path);
            throw error;
        }
    }

    /** Connect to the port the user picked and remember it for next time */
    async connect(path) {
        this.paused = false;
        return this.runExclusive(async () => {
            const status = this.serial.getConnectionStatus();
            if (status.isConnected && status.port === path) return { success: true, port: path };
            const ports = await this.serial.getAvailablePorts();
            return this.open(ports.find((port) => port.path === path) || { path });
        });
    }

    /** Disconnect and stay disconnected until the user connects again */
    async disconnect() {
        this.paused = true;
        return this.runExclusive(() => this.serial.disconnect());
    }

    async open(port, options = {}) {
        this.onConnecting(port.path);
        const result = await this.serial.connectToDevice(port.path, { ...this.getOptions(), ...options });
        if (result.responsive) {
            this.remember({
                path: port.path,
                vendorId: port.vendorId || '',
                productId: port.productId || '',
                serialNumber: port.serialNumber || ''
            });
        }
        return result;
    }

    runExclusive(task) {
        this.pending++;
        const run = this.current.then(task).finally(() => { this.pending--; });
        this.current = run.catch(() => {});
        return run;
    }
}

module.exports = { AutoConnector, findRememberedPort };
