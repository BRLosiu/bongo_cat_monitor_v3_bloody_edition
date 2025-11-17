const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');

/**
 * ESP32 Serial Communication Manager
 * Handles connection, data transmission, and protocol implementation
 */
class ESP32SerialManager {
    constructor(eventEmitter) {
        this.eventEmitter = eventEmitter;
        this.port = null;
        this.parser = null;
        this.isConnected = false;
        this.currentPortPath = null;
        this.currentBaudRate = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 3;
        this.reconnectTimer = null;
        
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
        
        // Animation state tracking
        this.streakModeActive = false;
        this.idleModeActive = false;
        
        console.log('ESP32 Serial Manager initialized');
    }

    /**
     * Get list of available serial ports
     */
    async getAvailablePorts() {
        try {
            const ports = await SerialPort.list();
            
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
                       vendorId.includes('0403');
            });
            
            console.log(`Found ${ports.length} total ports, ${esp32Ports.length} likely ESP32 ports`);
            return ports.map(port => ({
                path: port.path,
                manufacturer: port.manufacturer || 'Unknown',
                productId: port.productId || '',
                vendorId: port.vendorId || '',
                isESP32Likely: esp32Ports.includes(port)
            }));
        } catch (error) {
            console.error('Failed to list serial ports:', error);
            throw new Error(`Port scanning failed: ${error.message}`);
        }
    }

    /**
     * Connect to ESP32 device
     */
    async connectToDevice(portPath, options = {}) {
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
            this.port = new SerialPort({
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
            this.reconnectAttempts = 0;

            // Wait for ESP32 to restart (critical for proper communication)
            console.log('Waiting 2 seconds for ESP32 restart...');
            await this.sleep(2000);

            // Test connection with PING
            await this.sendTestPing();

            // Send initial sync
            await this.sendInitialSync();

            // Probe responsiveness and auto-fallback baud if needed
            const responsive = await this.probeDeviceResponsive(1500);
            if (!responsive) {
                const altBaud = (config.baudRate === 921600) ? 115200 : 921600;
                console.warn(`No response detected at ${config.baudRate} baud. Trying fallback baud ${altBaud}...`);
                await this.reopenWithBaud(portPath, { ...config, baudRate: altBaud });
                const responsiveAfter = await this.probeDeviceResponsive(2000);
                if (!responsiveAfter) {
                    console.warn('ESP32 still not responding after baud fallback. Continuing anyway.');
                } else {
                    console.log(`✅ Baud fallback successful: now using ${altBaud}`);
                }
            }

            // Emit connection event
            this.eventEmitter.emit('connection-change', {
                connected: true,
                port: portPath
            });

            console.log(`Successfully connected to ESP32 on ${portPath}`);
            return { success: true, port: portPath };

        } catch (error) {
            console.error('ESP32 connection failed:', error);
            await this.cleanup();
            
            throw new Error(`Connection failed: ${error.message}`);
        }
    }

    async reopenWithBaud(portPath, config) {
        await this.cleanup();
        console.log(`Re-opening port ${portPath} at baud ${config.baudRate}...`);
        this.port = new SerialPort({ path: portPath, ...config });
        this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\n' }));
        this.setupEventHandlers();
        await new Promise((resolve, reject) => {
            this.port.on('open', () => resolve());
            this.port.on('error', (error) => reject(error));
        });
        this.currentPortPath = portPath;
        this.isConnected = true;
        this.currentBaudRate = config.baudRate;
        this.reconnectAttempts = 0;
        console.log('Waiting 1.5 seconds after baud change...');
        await this.sleep(1500);
        try { await this.sendTestPing(); } catch {}
        try { await this.sendInitialSync(); } catch {}
    }

    async probeDeviceResponsive(timeoutMs = 1500) {
        // Probe using PING/PONG since skin commands are removed
        try { await this.sendCommand('PING', 'high'); } catch {}
        return await this.waitForResponsePrefixes(['PONG', 'READY:', 'UPLOAD_', 'FILE_', 'SESSION_'], timeoutMs)
            .catch(() => false);
    }

    waitForResponsePrefixes(prefixes, timeoutMs = 1000) {
        return new Promise((resolve, reject) => {
            let timeoutId;
            const onData = (data) => {
                if (prefixes.some((p) => data.includes(p))) {
                    cleanup();
                    resolve(true);
                }
            };
            const cleanup = () => {
                if (timeoutId) clearTimeout(timeoutId);
                if (this.eventEmitter) this.eventEmitter.removeListener('serial-data', onData);
            };
            if (!this.eventEmitter) {
                reject(new Error('EventEmitter not initialized'));
                return;
            }
            this.eventEmitter.on('serial-data', onData);
            timeoutId = setTimeout(() => {
                cleanup();
                reject(new Error('No matching serial response within timeout'));
            }, timeoutMs);
        });
    }

    /**
     * Disconnect from ESP32
     */
    async disconnect() {
        try {
            console.log('Disconnecting from ESP32...');
            
            if (this.reconnectTimer) {
                clearTimeout(this.reconnectTimer);
                this.reconnectTimer = null;
            }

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
            const currentTime = new Date().toLocaleTimeString('en-US', { 
                hour12: false, 
                hour: '2-digit', 
                minute: '2-digit' 
            });
            
            await this.sendCommand(`TIME:${currentTime}`);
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
                    this.lowPriorityQueue = this.lowPriorityQueue.filter(item => 
                        !item.command.startsWith(commandType + ':')
                    );
                    console.log('📊 COALESCING: Replaced stale', commandType, 'command');
                }
                this.lowPriorityQueue.push(queueItem);
            }

            this.processCommandQueues();
        });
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
            await new Promise((resolve, reject) => {
                this.port.write(fullCommand, (error) => {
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
     * Send combined stats to ESP32 using new enhanced protocol
     */
    async sendCombinedStats(systemStats, typingStats) {
        try {
            const wpm = Math.round(typingStats.wpm || 0);
            
            // For now, send WPM using legacy format to maintain functionality
            // TODO: Replace with dynamic stats system in Phase 2
            const wmpCommand = `WPM:${wpm}`;
            await this.sendCommand(wmpCommand);
            
            // Send animation commands based on WPM  
            await this.sendAnimationCommands(wpm, typingStats.isActive || false);
            
        } catch (error) {
            console.error('Failed to send combined stats:', error);
        }
    }

    /**
     * Configure dynamic stats display on ESP32
     * @param {Array} selectedStats - Array of stat names to display
     */
    async sendStatsConfiguration(selectedStats) {
        try {
            const config = selectedStats.join(',');
            await this.sendCommand(`STATS_CONFIG:${config}`);
            console.log('📊 Sent stats configuration:', config);
        } catch (error) {
            console.error('Failed to send stats configuration:', error);
        }
    }

    /**
     * Send dynamic stats data to ESP32
     * @param {Object} statsData - Object containing stat values
     */
    async sendDynamicStats(statsData) {
        try {
            const values = Object.values(statsData).map(val => 
                typeof val === 'number' ? Math.round(val * 10) / 10 : val
            );
            const data = values.join(',');
            await this.sendCommand(`STATS_DATA:${data}`);
        } catch (error) {
            console.error('Failed to send dynamic stats:', error);
        }
    }

    /**
     * Send animation commands based on WPM (matching original engine.py)
     */
    async sendAnimationCommands(wpm, isTyping) {
        try {
            if (isTyping && wpm > 0) {
                // Convert WPM to animation speed like original engine.py
                const animationSpeed = this.wpmToAnimationSpeed(wpm);
                await this.sendCommand(`SPEED:${animationSpeed}`);
                
                // Handle streak mode (65+ WPM like original)
                if (wpm >= 65) {
                    if (!this.streakModeActive) {
                        await this.sendCommand('STREAK_ON');
                        this.streakModeActive = true;
                    }
                } else {
                    if (this.streakModeActive) {
                        await this.sendCommand('STREAK_OFF');
                        this.streakModeActive = false;
                    }
                }
                
                // Reset idle mode when typing starts
                if (this.idleModeActive) {
                    this.idleModeActive = false;
                }
                
            } else {
                // No typing - send STOP command like original engine.py
                if (!this.idleModeActive) {
                    await this.sendCommand('STOP');
                    
                    // Turn off streak when stopping
                    if (this.streakModeActive) {
                        await this.sendCommand('STREAK_OFF');
                        this.streakModeActive = false;
                    }
                    
                    this.idleModeActive = true;
                }
            }
            
        } catch (error) {
            console.error('Failed to send animation commands:', error);
        }
    }

    /**
     * Convert WPM to animation speed (matching original engine.py algorithm)
     */
    wpmToAnimationSpeed(wpm) {
        if (wpm <= 0) return 500; // Slow animation for no typing
        
        // Original engine.py thresholds:
        // Slow: < 20 WPM -> speed 80+
        // Normal: 20-40 WPM -> speed 80-150  
        // Fast: 40+ WPM -> speed 150+
        
        const maxWpm = 200; // Max WPM cap
        const minSpeed = 30; // Fastest animation (30ms)
        const maxSpeed = 500; // Slowest animation (500ms)
        
        // Clamp WPM and calculate speed
        const clampedWpm = Math.min(wpm, maxWpm);
        const normalized = clampedWpm / maxWpm;
        const speed = maxSpeed - (normalized * (maxSpeed - minSpeed));
        
        return Math.max(Math.min(Math.round(speed), maxSpeed), minSpeed);
    }

    /**
     * Send system stats to ESP32 (legacy method)
     */
    async sendSystemStats(stats) {
        // This is now handled by sendCombinedStats
        console.log('Legacy sendSystemStats called - use sendCombinedStats instead');
    }

    /**
     * Send typing stats to ESP32 (legacy method)
     */
    async sendTypingStats(stats) {
        // This is now handled by sendCombinedStats
        console.log('Legacy sendTypingStats called - use sendCombinedStats instead');
    }

    /**
     * Send current time to ESP32
     */
    async sendTimeUpdate() {
        try {
            const currentTime = new Date().toLocaleTimeString('en-US', { 
                hour12: false, 
                hour: '2-digit', 
                minute: '2-digit' 
            });
            await this.sendCommand(`TIME:${currentTime}`);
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

        // Handle port errors
        this.port.on('error', (error) => {
            console.error('Serial port error:', error);
            this.handleConnectionError(error);
        });

        // Handle port close
        this.port.on('close', () => {
            console.log('Serial port closed');
            if (this.isConnected) {
                this.handleConnectionError(new Error('Port closed unexpectedly'));
            }
        });
    }

    /**
     * Handle connection errors and attempt reconnection
     */
    async handleConnectionError(error) {
        console.error('Connection error occurred:', error);
        
        this.isConnected = false;
        this.eventEmitter.emit('connection-change', {
            connected: false,
            port: null,
            error: error.message
        });

        // Attempt reconnection if configured
        if (this.reconnectAttempts < this.maxReconnectAttempts && this.currentPortPath) {
            this.reconnectAttempts++;
            console.log(`Attempting reconnection ${this.reconnectAttempts}/${this.maxReconnectAttempts}...`);
            
            this.reconnectTimer = setTimeout(async () => {
                try {
                    await this.connectToDevice(this.currentPortPath);
                } catch (reconnectError) {
                    console.error('Reconnection failed:', reconnectError);
                }
            }, 3000);
        }
    }

    /**
     * Cleanup resources
     */
    async cleanup() {
        this.isConnected = false;
        this.highPriorityQueue = [];
        this.lowPriorityQueue = [];
        this.isProcessingQueues = false;
        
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