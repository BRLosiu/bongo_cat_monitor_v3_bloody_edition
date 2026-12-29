const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');

/**
 * ESP32 Serial Communication Manager
 * Handles connection, data transmission, and protocol implementation
 */
class ESP32SerialManager {
    constructor(eventEmitter, PortClass = SerialPort) {
        this.eventEmitter = eventEmitter;
        this.PortClass = PortClass;
        this.port = null;
        this.parser = null;
        this.isConnected = false;
        this.currentPortPath = null;
        this.currentBaudRate = null;
        
        // DUAL-QUEUE SYSTEM: Fix command flooding and animation freezes
        this.highPriorityQueue = [];    // Animations, WPM - 20ms intervals
        this.lowPriorityQueue = [];     // Stats, settings - 150ms intervals
        this.isProcessingQueues = false;
        this.lastHighPriorityTime = 0;
        this.lastLowPriorityTime = 0;
        this.highPriorityInterval = 10;   // Faster lane for uploads/animations
        this.lowPriorityInterval = 500;   // Keep conservative for stats/settings
        
        // Command rate monitoring for performance analysis
        this.commandCount = 0;
        this.lastRateCheck = Date.now();
        
        console.log('ESP32 Serial Manager initialized');
    }

    /**
     * Get list of available serial ports
     */
    async getAvailablePorts() {
        try {
            const ports = await this.PortClass.list();
            
            // Filter for likely ESP32 ports
            const esp32Ports = ports.filter(port => {
                const manufacturer = (port.manufacturer || '').toLowerCase();
                const productId = (port.productId || '').toLowerCase();
                const vendorId = (port.vendorId || '').toLowerCase();
                
                return manufacturer.includes('espressif') || 
                       manufacturer.includes('silicon labs') ||
                       manufacturer.includes('ftdi') ||
                       productId.includes('2303') ||
                       vendorId.includes('10c4') ||
                       vendorId.includes('1a86') || // CH340, common on ESP32 boards
                       vendorId.includes('0403');
            });
            
            console.log(`Found ${ports.length} total ports, ${esp32Ports.length} likely ESP32 ports`);
            return ports.map(port => ({
                path: port.path,
                manufacturer: port.manufacturer || 'Unknown',
                productId: port.productId || '',
                vendorId: port.vendorId || '',
                serialNumber: port.serialNumber || '',
                isESP32Likely: esp32Ports.includes(port)
            }));
        } catch (error) {
            console.error('Failed to list serial ports:', error);
            throw new Error(`Port scanning failed: ${error.message}`);
        }
    }

    /**
     * Connect to ESP32 device. With requireResponse a device that never answers is
     * let go with a NO_RESPONSE error, otherwise it is used anyway.
     */
    async connectToDevice(portPath, { requireResponse = false, ...options } = {}) {
        try {
            if (this.isConnected) {
                await this.disconnect();
            }

            const config = {
                baudRate: options.baudRate || 921600,
                dataBits: 8,
                stopBits: 1,
                parity: 'none',
                ...options
            };

            console.log(`Connecting to ESP32 on ${portPath} with config:`, config);

            // Create serial port connection
            this.port = new this.PortClass({
                path: portPath,
                ...config
            });

            // Set up parser for reading lines
            this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\n' }));

            // Set up event handlers
            this.setupEventHandlers();

            // Wait for port to open
            await new Promise((resolve, reject) => {
                this.port.on('open', () => {
                    console.log(`Serial port ${portPath} opened successfully`);
                    resolve();
                });
                
                this.port.on('error', (error) => {
                    console.error('Serial port open error:', error);
                    reject(error);
                });
            });

            this.currentPortPath = portPath;
            this.isConnected = true;
            this.currentBaudRate = config.baudRate;

            // Wait for ESP32 to restart (critical for proper communication)
            console.log('Waiting 2 seconds for ESP32 restart...');
            await this.sleep(2000);

            // Test connection with PING
            await this.sendTestPing();

            // Send initial sync
            await this.sendInitialSync();

            // Probe responsiveness and auto-fallback baud if needed
            let responsive = await this.probeDeviceResponsive(1500);
            this.assertStillConnected();
            if (!responsive) {
                const altBaud = (config.baudRate === 921600) ? 115200 : 921600;
                console.warn(`No response detected at ${config.baudRate} baud. Trying fallback baud ${altBaud}...`);
                await this.reopenWithBaud(portPath, { ...config, baudRate: altBaud });
                // The factory program talks at this speed and takes its time to start after the port is opened anew
                responsive = await this.probeDeviceResponsive(4000);
                if (!responsive && requireResponse) {
                    throw Object.assign(new Error('The device does not answer'), { code: 'NO_RESPONSE' });
                }
                if (!responsive) {
                    console.warn('ESP32 still not responding after baud fallback. Continuing anyway.');
                } else {
                    console.log(`✅ Baud fallback successful: now using ${altBaud}`);
                }
            }

            const firmware = responsive ? await this.detectFirmware() : null;
            this.assertStillConnected();

            // Emit connection event
            this.eventEmitter.emit('connection-change', {
                connected: true,
                port: portPath,
                firmware
            });

            console.log(`Successfully connected to ESP32 on ${portPath}`);
            return { success: true, port: portPath, responsive };

        } catch (error) {
            console.error('ESP32 connection failed:', error);
            await this.cleanup();
            this.eventEmitter.emit('connection-change', {
                connected: false,
                port: null,
                error: error.message
            });
            
            throw Object.assign(new Error(`Connection failed: ${error.message}`), { code: error.code });
        }
    }

    /**
     * What the board's program can do:
     * 1 - only CPU, RAM, WPM and time
     * 2 - also outfits, furs, temperatures and paws that follow every key
     * 3 - also the bars screen and the user's own outfits
     * 4 - also the orange fur and the light screen
     * 5 - also the number of pressed keys
     * 6 - also the dragon fur
     */
    async detectFirmware() {
        const ask = async (question, start) => {
            const answer = this.waitForResponse((line) => line.includes(start), 700).catch(() => null);
            this.sendQuietly(question, 'high');
            return answer;
        };
        // Older programs ignore questions they do not know
        for (let attempt = 0; attempt < 2; attempt++) {
            const level = await ask('FIRMWARE?', 'FIRMWARE:');
            if (level) return Number(level.split('FIRMWARE:')[1]) || 3;
            if (await ask('BRIGHTNESS?', 'Brightness')) return 2;
        }
        return 1;
    }

    assertStillConnected() {
        if (!this.isConnected) {
            throw new Error('Device disconnected while connecting');
        }
    }

    async reopenWithBaud(portPath, config) {
        await this.cleanup();
        console.log(`Re-opening port ${portPath} at baud ${config.baudRate}...`);
        this.port = new this.PortClass({ path: portPath, ...config });
        this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\n' }));
        this.setupEventHandlers();
        await new Promise((resolve, reject) => {
            this.port.on('open', () => resolve());
            this.port.on('error', (error) => reject(error));
        });
        this.currentPortPath = portPath;
        this.isConnected = true;
        this.currentBaudRate = config.baudRate;
        console.log('Waiting 1.5 seconds after baud change...');
        await this.sleep(1500);
        try { await this.sendTestPing(); } catch {}
        try { await this.sendInitialSync(); } catch {}
    }

    async probeDeviceResponsive(timeoutMs = 1500) {
        // Probe using PING/PONG since skin commands are removed
        const signs = ['PONG', 'READY:', 'UPLOAD_', 'FILE_', 'SESSION_'];
        const answered = this.waitForResponse((line) => signs.some((sign) => line.includes(sign)), timeoutMs)
            .then(() => true, () => false);
        // Opening the port restarts the cat, and a cat that is still starting does not hear a question asked
        // too early. So it is asked again and again until it answers or the time is up
        const ask = () => { this.sendCommand('PING', 'high').catch(() => {}); };
        ask();
        const again = setInterval(ask, 400);
        try {
            return await answered;
        } finally {
            clearInterval(again);
        }
    }

    /** Waits for a line from the board that matches and returns it */
    waitForResponse(matches, timeoutMs = 1000) {
        return new Promise((resolve, reject) => {
            const onData = (line) => {
                if (matches(line)) finish(() => resolve(line));
            };
            const finish = (settle) => {
                clearTimeout(timer);
                this.eventEmitter.removeListener('serial-data', onData);
                settle();
            };
            const timer = setTimeout(() => finish(() => reject(new Error('No matching serial response within timeout'))), timeoutMs);
            this.eventEmitter.on('serial-data', onData);
        });
    }

    /**
     * Disconnect from ESP32
     */
    async disconnect() {
        try {
            console.log('Disconnecting from ESP32...');
            
            await this.cleanup();

            this.eventEmitter.emit('connection-change', {
                connected: false,
                port: null
            });

            console.log('ESP32 disconnected successfully');
            return { success: true };

        } catch (error) {
            console.error('Disconnect error:', error);
            throw new Error(`Disconnect failed: ${error.message}`);
        }
    }

    /**
     * Send test PING to verify connection
     */
    async sendTestPing() {
        try {
            console.log('Sending PING test...');
            await this.sendCommand('PING');
            await this.sleep(100);
            
            // Note: ESP32 might not respond to PING, that's normal
            console.log('PING sent (response not required)');
        } catch (error) {
            console.warn('PING test failed:', error);
            // Don't throw error, PING response is optional
        }
    }

    /**
     * Send initial synchronization data
     */
    async sendInitialSync() {
        try {
            console.log('Sending initial sync...');
            
            // Send current time
            await this.sendCommand(`TIME:${this.formatTime()}`);
            await this.sleep(50);
            
            // Send initial stats (will be updated by monitoring systems)
            await this.sendCommand('CPU:0');
            await this.sleep(50);
            await this.sendCommand('RAM:0');
            await this.sleep(50);
            await this.sendCommand('WPM:0');
            
            console.log('Initial sync completed');
        } catch (error) {
            console.error('Initial sync failed:', error);
            // Don't throw error, sync can be retried
        }
    }

    /**
     * Send command to ESP32 with automatic priority detection
     */
    async sendCommand(command, priority = null) {
        return new Promise((resolve, reject) => {
            if (!this.isConnected || !this.port) {
                reject(new Error('Not connected to ESP32'));
                return;
            }

            // Auto-detect priority if not specified
            const commandPriority = priority || this.getCommandPriority(command);
            const queueItem = { command, resolve, reject, priority: commandPriority };

            // Add to appropriate queue with coalescing for stats
            if (commandPriority === 'high') {
                this.highPriorityQueue.push(queueItem);
            } else {
                // LOW PRIORITY: Coalesce stats commands (keep only most recent)
                if (command.startsWith('STATS_DATA:') || command.startsWith('STATS_CONFIG:')) {
                    // Remove any existing stats commands of the same type
                    const commandType = command.split(':')[0];
                    this.lowPriorityQueue = this.lowPriorityQueue.filter(item => {
                        const replaced = item.command.startsWith(commandType + ':');
                        if (replaced) item.resolve();
                        return !replaced;
                    });
                    console.log('📊 COALESCING: Replaced stale', commandType, 'command');
                }
                this.lowPriorityQueue.push(queueItem);
            }

            this.processCommandQueues();
        });
    }

    /**
     * Send a command whose failure does not matter, e.g. a paw tap while the cable is being pulled
     */
    sendQuietly(command, priority = null) {
        return this.sendCommand(command, priority).catch(() => {});
    }

    /**
     * Determine command priority based on command type
     */
    getCommandPriority(command) {
        // HIGH PRIORITY: Animations and WPM (critical for smooth display)
        if (command.startsWith('WPM:') || 
            command.startsWith('SPEED:') || 
            command.startsWith('STREAK_') || 
            command.startsWith('ANIM:') ||
            command.startsWith('STOP')) {
            return 'high';
        }
        
        // HIGH PRIORITY: Keypress-driven animation commands (immediate visual feedback)
        if (command.startsWith('PAW_FRAME:') ||
            command === 'PAW_IDLE' ||
            command === 'IDLE_START' ||
            command === 'KEYPRESS_EFFECTS_ON' ||
            command === 'KEYPRESS_EFFECTS_OFF' ||
            command === 'KEYPRESS_HAPPY_ON' ||
            command === 'KEYPRESS_HAPPY_OFF') {
            return 'high';
        }
        
        // Treat upload protocol commands as HIGH to avoid low-queue throttling
        if (command.startsWith('SKIN_UPLOAD_START:') ||
            command.startsWith('SKIN_FILE_START:') ||
            command.startsWith('SFD:') ||
            command.startsWith('SKIN_FILE_END:') ||
            command.startsWith('SKIN_UPLOAD_COMPLETE:') ||
            command.startsWith('UPLOAD_START:') ||
            command.startsWith('FILE_START:') ||
            command.startsWith('CHUNK:') ||
            command.startsWith('FILE_END:') ||
            command.startsWith('UPLOAD_END:')) {
            return 'high';
        }

        // LOW PRIORITY: Stats and settings (can be delayed)
        return 'low';
    }

    /**
     * Process both command queues with priority-based timing
     */
    async processCommandQueues() {
        if (this.isProcessingQueues) {
            return;
        }

        this.isProcessingQueues = true;

        try {
            const now = Date.now();

            // Process HIGH PRIORITY queue first (animations, WPM)
            if (this.highPriorityQueue.length > 0) {
                const timeSinceLastHigh = now - this.lastHighPriorityTime;
                if (timeSinceLastHigh >= this.highPriorityInterval) {
                    const { command, resolve, reject } = this.highPriorityQueue.shift();
                    try {
                        await this.sendCommandNow(command, 'HIGH');
                        this.lastHighPriorityTime = Date.now();
                        resolve && resolve();
                    } catch (error) {
                        console.error('Failed high priority command:', error);
                        this.lastHighPriorityTime = Date.now();
                        reject && reject(error);
                    }
                }
            }

            // Process LOW PRIORITY queue (stats, settings) - less frequently
            if (this.lowPriorityQueue.length > 0) {
                const timeSinceLastLow = now - this.lastLowPriorityTime;
                if (timeSinceLastLow >= this.lowPriorityInterval) {
                    const { command, resolve, reject } = this.lowPriorityQueue.shift();
                    try {
                        await this.sendCommandNow(command, 'LOW');
                        this.lastLowPriorityTime = Date.now();
                        resolve && resolve();
                    } catch (error) {
                        console.error('Failed low priority command:', error);
                        this.lastLowPriorityTime = Date.now();
                        reject && reject(error);
                    }
                }
            }

        } catch (error) {
            console.error('Queue processing error:', error);
        } finally {
            this.isProcessingQueues = false;

            // Continue processing if there are more commands
            if (this.highPriorityQueue.length > 0 || this.lowPriorityQueue.length > 0) {
                setTimeout(() => this.processCommandQueues(), 10);
            }
        }
    }

    /**
     * Send command immediately (used by queue processor)
     */
    async sendCommandNow(command, priority) {
        try {
            const fullCommand = `${command}\n`;
            const port = this.port;
            if (!port?.isOpen) {
                throw new Error('Serial port is closed');
            }
            await new Promise((resolve, reject) => {
                // A write to a port that closes meanwhile may never call back
                const onClose = () => reject(new Error('Serial port closed'));
                port.once('close', onClose);
                port.write(fullCommand, (error) => {
                    port.removeListener('close', onClose);
                    if (error) {
                        reject(error);
                    } else {
                        resolve();
                    }
                });
            });

            // Enhanced logging with priority and rate monitoring
            this.commandCount++;
            const now = Date.now();
            if (now - this.lastRateCheck > 5000) { // Every 5 seconds
                const commandsPerSecond = this.commandCount / 5;

                this.commandCount = 0;
                this.lastRateCheck = now;
            }
            
            if (priority === 'HIGH' || command.includes('PING') || command.includes('TIME:')) {
                console.log(`📡 [${priority}] ${command}`);
            }

        } catch (error) {
            console.error(`Failed to send ${priority} command ${command}:`, error);
            throw error;
        }
    }

    /**
     * HH:MM with midnight as 00, the only form the firmware accepts
     */
    formatTime(date = new Date()) {
        const pad = (value) => String(value).padStart(2, '0');
        return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    /**
     * Send current time to ESP32
     */
    async sendTimeUpdate() {
        try {
            await this.sendCommand(`TIME:${this.formatTime()}`);
        } catch (error) {
            console.error('Failed to send time update:', error);
        }
    }

    /**
     * Send display settings to ESP32
     */
    async sendDisplaySettings(settings) {
        try {
            console.log('Sending display settings to ESP32:', settings);
            
            // Only send commands that the firmware currently supports.
            await this.sendCommand(`DISPLAY_WPM:${settings.showWpm ? 'ON' : 'OFF'}`);
            await this.sleep(50);
            
            await this.sendCommand(`DISPLAY_TIME:${settings.showTime ? 'ON' : 'OFF'}`);
            await this.sleep(50);
            
            if (settings.timeFormat) {
                await this.sendCommand(`TIME_FORMAT:${settings.timeFormat}`);
                await this.sleep(50);
            }
            
            if (settings.sleepTimeout) {
                await this.sendCommand(`SLEEP_TIMEOUT:${settings.sleepTimeout}`);
                await this.sleep(50);
            }
            
            // Save settings to ESP32 EEPROM for persistence
            await this.sendCommand('SAVE_SETTINGS');
            await this.sleep(50);
            
            console.log('Display settings sent and saved to ESP32 successfully');
        } catch (error) {
            console.error('Failed to send display settings:', error);
            // Don't throw error - settings were applied locally successfully
            // ESP32 communication failure shouldn't prevent local settings application
        }
    }

    /**
     * Setup event handlers for serial port
     */
    setupEventHandlers() {
        // Handle incoming data
        this.parser.on('data', (data) => {
            const cleanData = data.trim();
            if (cleanData) {
                console.log(`ESP32 Response: ${cleanData}`);
                this.eventEmitter.emit('serial-data', cleanData);
            }
        });

        const port = this.port;

        // Handle port errors
        port.on('error', (error) => {
            console.error('Serial port error:', error);
            this.handleConnectionLost(port, error);
        });

        // Handle port close
        port.on('close', () => {
            console.log('Serial port closed');
            this.handleConnectionLost(port, new Error('Port closed unexpectedly'));
        });
    }

    /**
     * Report a lost connection. Reconnecting is up to AutoConnector.
     */
    async handleConnectionLost(port, error) {
        // Ignore ports already replaced or closed on purpose, and failures while opening
        if (port !== this.port || !this.isConnected) {
            return;
        }

        console.error('Connection lost:', error);
        await this.cleanup();
        this.eventEmitter.emit('connection-change', {
            connected: false,
            port: null,
            error: error.message
        });
    }

    /**
     * Cleanup resources
     */
    async cleanup() {
        this.isConnected = false;
        const unsent = [...this.highPriorityQueue, ...this.lowPriorityQueue];
        this.highPriorityQueue = [];
        this.lowPriorityQueue = [];
        this.isProcessingQueues = false;
        unsent.forEach(({ reject }) => reject(new Error('Disconnected from ESP32')));
        
        if (this.parser) {
            this.parser.removeAllListeners();
            this.parser = null;
        }
        
        if (this.port && this.port.isOpen) {
            await new Promise((resolve) => {
                this.port.close((error) => {
                    if (error) {
                        console.error('Error closing port:', error);
                    }
                    resolve();
                });
            });
        }
        
        this.port = null;
        this.currentPortPath = null;
    }

    /**
     * Utility sleep function
     */
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Get connection status
     */
    getConnectionStatus() {
        return {
            isConnected: this.isConnected,
            port: this.currentPortPath,
            queueLength: (this.highPriorityQueue?.length || 0) + (this.lowPriorityQueue?.length || 0),
            highPriorityQueue: this.highPriorityQueue?.length || 0,
            lowPriorityQueue: this.lowPriorityQueue?.length || 0
        };
    }
}

module.exports = ESP32SerialManager;