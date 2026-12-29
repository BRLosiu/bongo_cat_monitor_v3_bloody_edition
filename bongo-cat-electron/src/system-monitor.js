const os = require('os');
const si = require('systeminformation');

const isWindows = process.platform === 'win32';

/**
 * Collects what the cat can show about the computer and reports it regularly.
 */
class SystemMonitor {
    constructor(eventEmitter, sensorReader = null) {
        this.eventEmitter = eventEmitter;
        this.sensorReader = sensorReader;
        this.timer = null;
        this.intervalMs = 1000;
        this.updateInProgress = false;
        this.lastStats = null;
    }

    async startMonitoring(interval = 1000) {
        if (this.timer) return { success: true };
        this.intervalMs = interval;
        this.timer = setInterval(() => this.updateSystemStats(), interval);
        await this.updateSystemStats();
        return { success: true };
    }

    stopMonitoring() {
        clearInterval(this.timer);
        this.timer = null;
        return { success: true };
    }

    updateInterval(interval) {
        this.stopMonitoring();
        return this.startMonitoring(interval);
    }

    isActive() {
        return this.timer !== null;
    }

    async getCurrentStats() {
        return this.lastStats || this.updateSystemStats();
    }

    async updateSystemStats() {
        if (this.updateInProgress) return this.lastStats;
        this.updateInProgress = true;
        try {
            this.lastStats = await this.collect();
            this.eventEmitter.emit('enhanced-stats', this.lastStats);
        } catch (error) {
            console.error('Failed to read system stats:', error);
        } finally {
            this.updateInProgress = false;
        }
        return this.lastStats;
    }

    async collect() {
        const [load, memory, sensors] = await Promise.all([si.currentLoad(), this.memoryUsage(), this.readSensors()]);
        return {
            cpu: { usage: load.currentLoad || 0, temperature: sensors.cpuTemperature },
            memory: { usage: memory },
            gpu: { usage: sensors.gpuUsage, temperature: sensors.gpuTemperature },
            system: { platform: process.platform },
            timestamp: Date.now()
        };
    }

    async memoryUsage() {
        if (isWindows) return (1 - os.freemem() / os.totalmem()) * 100;
        const { active, total } = await si.mem();
        return (active / total) * 100;
    }

    async readSensors() {
        if (this.sensorReader) return this.sensorReader.latest();
        const [cpu, graphics] = await Promise.all([si.cpuTemperature(), si.graphics()]);
        const gpu = graphics.controllers.find((controller) => controller.temperatureGpu) || {};
        return {
            cpuTemperature: cpu.main || null,
            gpuUsage: gpu.utilizationGpu ?? null,
            gpuTemperature: gpu.temperatureGpu ?? null
        };
    }
}

module.exports = SystemMonitor;
