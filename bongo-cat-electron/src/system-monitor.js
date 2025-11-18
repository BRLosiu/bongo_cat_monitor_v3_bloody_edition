const si = require('systeminformation');
const { exec, execFile } = require('child_process');
const os = require('os');

/**
 * Enhanced System Monitor
 * Tracks CPU, RAM, GPU, temperatures, storage, network, and other system statistics
 */
class SystemMonitor {
    constructor(eventEmitter) {
        this.eventEmitter = eventEmitter;
        this.isMonitoring = false;
        this.monitoringInterval = null;
        this.updateInterval = 1000; // Default 1 second
        
        // Cache for LHM-optimized system stats (storage/network removed)
        this.lastStats = {
            cpu: { usage: 0, temperature: null },
            memory: { usage: 0, available: 0 },
            gpu: { usage: null, temperature: null },
            system: { uptime: 0, platform: this.platform },
            timestamp: Date.now()
        };
        
        // Enhanced capabilities flags
        this.capabilities = {
            cpuTemp: false,
            gpuUsage: false,
            gpuTemp: false,
            networkSpeed: false,
            storageTemp: false
        };
        
        // Platform-specific monitoring tools
        this.platform = os.platform();
        
        // Performance caching with tiered refresh rates
        this.cachedGraphics = null;
        this.lastCacheUpdate = 0;
        this.cachedCpuTemp = null;
        this.lastCpuTempUpdate = 0;
        this.cachedLhmData = null;
        this.lastLhmUpdate = 0;
        
        // Performance optimization with reduced lag
        this.cpuLoadArray = [];
        this.maxCpuSamples = 2; // Keep last 2 samples for minimal smoothing (reduced from 5)
        
        // LHM (LibreHardwareMonitor) Integration with performance optimizations
        this.lhmNamespaces = ['root\\LibreHardwareMonitor', 'root\\OpenHardwareMonitor'];
        this.lhmNamespaceIndex = 0;
        this.cachedLhmNamespace = null;
        this.lhmConfig = {
            enabled: this.platform === 'win32', // Only enable on Windows
            queryTimeoutMs: 2000, // Increased timeout for stability
            debugMode: this.platform === 'win32',  // Enable debug logs only on Windows
            cacheTimeMs: 5000, // Cache LHM data for 5 seconds to reduce PowerShell overhead
            maxConsecutiveFailures: 3 // Disable LHM faster on failures
        };
        
        // LHM sensor mapping and state
        this.lhmState = {
            isAvailable: false,
            lastSensorData: null,
            lastSuccessfulQuery: 0,
            consecutiveFailures: 0,
            maxFailures: 3, // Reduced from 5 for faster fallback
            // EMA smoothing state
            emaState: {
                cpuUsage: null,
                cpuTemp: null,
                gpuUsage: null,
                gpuTemp: null,
                alpha: 0.3 // EMA smoothing factor
            },
            // Last good values for fallback
            lastGoodValues: {
                cpuUsage: null,
                cpuTemp: null,
                gpuUsage: null,
                gpuTemp: null
            }
        };
        
        // LHM sensor priority lists
        this.lhmSensorPriority = {
            cpuTemp: ['CPU Package', 'Tctl', 'Tdie', 'CPU CCD1', 'CPU CCD2', 'CPU CCD#1', 'CPU CCD#2'],
            cpuLoad: ['CPU Total'],
            gpuTemp: ['GPU Core', 'GPU Memory', 'GPU Hot Spot', 'GPU Temperature', 'GPU Die', 'Graphics Temperature', 'AMD Radeon Graphics', 'Intel Graphics', 'Temperature 1', 'Temperature'],
            gpuLoad: ['GPU Core', 'GPU Memory Controller', 'GPU Video Engine', 'GPU 3D']
        };
        
        console.log('System Monitor initialized with LHM support:', this.lhmConfig.enabled);
    }

    /**
     * Start system monitoring
     */
    async startMonitoring(interval = 1000) {
        try {
            if (this.isMonitoring) {
                console.log('System monitoring already running');
                return { success: true };
            }

            this.updateInterval = interval;
            console.log(`Starting system monitoring with ${interval}ms interval`);

            // Get initial system info
            console.log('📊 SystemMonitor: Getting initial stats...');
            await this.updateSystemStats();

            // Start monitoring loop
            console.log(`📊 SystemMonitor: Starting interval loop every ${this.updateInterval}ms`);
            this.monitoringInterval = setInterval(async () => {
                try {

                    await this.updateSystemStats();
                } catch (error) {
                    console.error('Error in monitoring loop:', error);
                }
            }, this.updateInterval);

            this.isMonitoring = true;
            console.log('📊 SystemMonitor: isMonitoring set to true');
            console.log('System monitoring started successfully');
            
            return { success: true };

        } catch (error) {
            console.error('Failed to start system monitoring:', error);
            throw new Error(`Monitoring start failed: ${error.message}`);
        }
    }

    /**
     * Stop system monitoring
     */
    stopMonitoring() {
        try {
            if (!this.isMonitoring) {
                console.log('System monitoring not running');
                return { success: true };
            }

            if (this.monitoringInterval) {
                clearInterval(this.monitoringInterval);
                this.monitoringInterval = null;
            }

            this.isMonitoring = false;
            this.cpuLoadArray = [];
            
            console.log('System monitoring stopped');
            return { success: true };

        } catch (error) {
            console.error('Failed to stop system monitoring:', error);
            throw new Error(`Monitoring stop failed: ${error.message}`);
        }
    }

    /**
     * Collect system statistics with LHM integration and performance priority
     */
    async collectEnhancedStats() {
        const startTime = Date.now();
        
        try {
            // Performance warning if previous collection took too long
            if (this.lastCollectionTime && this.lastCollectionTime > 1000) {
                console.warn(`⚠️ Previous stats collection took ${this.lastCollectionTime}ms - consider reducing frequency`);
            }
            // Use LHM-enhanced collection for more accurate temperature and GPU data
            let stats;
            if (this.lhmConfig.enabled) {
                try {
                    stats = await this.collectLhmEnhancedStats();
                } catch (lhmError) {
                    console.warn('LHM stats failed, falling back to legacy collection:', lhmError.message);
                    // Fallback to original system-information based collection
                    try {
                        stats = await this.getCoreStatsOptimized();
                    } catch (coreError) {
                        console.warn('Core stats failed, using minimal stats:', coreError.message);
                        stats = await this.getMinimalStatsNative();
                    }
                }
            } else {
                try {
                    stats = await this.getCoreStatsOptimized();
                } catch (coreError) {
                    console.warn('Core stats failed on non-Windows platform:', coreError.message);
                    stats = await this.getMinimalStatsNative();
                }
            }
            
            const totalTime = Date.now() - startTime;
            this.lastCollectionTime = totalTime;
            
            // Performance monitoring
            if (totalTime > 500) {
                console.warn(`🐌 Slow stats collection: ${totalTime}ms`);
            }

            if (this.platform !== 'win32') {
                stats.limitations = ['mac-basic-stats'];
            }
            
            return {
                ...stats,
                collectionTime: totalTime,
                timestamp: Date.now()
            };
            
        } catch (error) {
            console.error('❌ Enhanced stats collection failed:', error);
            return this.getMinimalStatsNative(); // Ultra-safe fallback
        }
    }

    /**
     * Get minimal stats using native Node.js APIs (FASTEST)
     */
    async getMinimalStatsNative() {
        try {
            const cpus = os.cpus();
            const totalMem = os.totalmem();
            const freeMem = os.freemem();
            const uptime = os.uptime();
            
            // Quick CPU load approximation (much faster than systeminformation)
            const loadAvg = os.loadavg ? os.loadavg()[0] : 0;
            const cpuUsageApprox = Math.min(loadAvg * 100 / cpus.length, 100);
            
            // Memory calculation
            const memUsed = totalMem - freeMem;
            const memUsagePercent = (memUsed / totalMem) * 100;
            
            return {
                cpu: {
                    usage: Math.round(cpuUsageApprox * 10) / 10,
                    cores: cpus.length,
                    temperature: null
                },
                memory: {
                    usage: Math.round(memUsagePercent * 10) / 10,
                    available: Math.round(freeMem / (1024 * 1024 * 1024) * 10) / 10,
                    total: Math.round(totalMem / (1024 * 1024 * 1024) * 10) / 10
                },
                gpu: {
                    vendor: this.cachedGraphics?.controllers?.[0]?.vendor || 'Unknown',
                    model: this.cachedGraphics?.controllers?.[0]?.model || 'Unknown',
                    vram: this.cachedGraphics?.controllers?.[0]?.vram || 0,
                    usage: this.cachedGraphics?.controllers?.[0]?.utilizationGpu || 0,
                    temperature: this.cachedGraphics?.controllers?.[0]?.temperatureGpu || null
                },
                storage: {
                    usage: this.cachedFsSize?.[0]?.use || 0,
                    total: Math.round((this.cachedFsSize?.[0]?.size || 0) / (1024 * 1024 * 1024) * 10) / 10,
                    readSpeed: 0,
                    writeSpeed: 0
                },
                network: {
                    downloadSpeed: 0,
                    uploadSpeed: 0,
                    interface: 'Unknown'
                },
                system: {
                    uptime: Math.round(uptime / 3600 * 10) / 10,
                    processes: 0,
                    platform: this.platform
                }
            };
            
        } catch (error) {
            console.error('Failed to get minimal stats:', error);
            // Return bare minimum
            return {
                cpu: { usage: 0, cores: 1, temperature: null },
                memory: { usage: 0, available: 0, total: 0 },
                gpu: { vendor: 'Unknown', model: 'Unknown', vram: 0, usage: null, temperature: null },
                storage: { usage: 0, total: 0, readSpeed: 0, writeSpeed: 0 },
                network: { downloadSpeed: 0, uploadSpeed: 0, interface: 'Unknown' },
                system: { uptime: 0, processes: 0, platform: this.platform }
            };
        }
    }

    /**
     * Check if various caches should be updated with different intervals
     */
    shouldUpdateCache() {
        const now = Date.now();
        return !this.lastCacheUpdate || (now - this.lastCacheUpdate) > 30000; // Graphics: 30 seconds
    }

    shouldUpdateCpuTempCache() {
        const now = Date.now();
        return !this.lastCpuTempUpdate || (now - this.lastCpuTempUpdate) > 5000; // CPU temp: 5 seconds
    }

    shouldUpdateLhmCache() {
        const now = Date.now();
        return !this.lastLhmUpdate || (now - this.lastLhmUpdate) > this.lhmConfig.cacheTimeMs;
    }

    /**
     * Get enhanced data from cache or update cache asynchronously
     */
    async getEnhancedDataCached() {
        try {
            // If cache is fresh, return immediately
            if (!this.shouldUpdateCache()) {
                return {};
            }

            // Update cache asynchronously (don't wait)
            this.updateCacheAsync();
            
            return {}; // Return empty for now, cache will be used next time
            
        } catch (error) {
            console.warn('Enhanced data collection failed:', error);
            return {};
        }
    }

    /**
     * Update graphics cache in background (non-blocking) - simplified for LHM
     */
    updateCacheAsync() {
        si.graphics().then((graphics) => {
            this.cachedGraphics = graphics;
            this.lastCacheUpdate = Date.now();
            console.log('📦 Graphics cache updated in background');
        }).catch(error => {
            console.warn('Background graphics cache update failed:', error);
        });
    }

    /**
     * Get core statistics that work reliably cross-platform (OPTIMIZED VERSION)
     */
    async getCoreStatsOptimized() {
        try {
            // PRIORITY 1: Essential stats with intelligent caching
            const promises = [
                si.currentLoad(), // Always fresh - this is fast
                si.mem()          // Always fresh - this is fast
            ];

            // Only get CPU temp if cache is stale
            if (this.shouldUpdateCpuTempCache()) {
                promises.push(si.cpuTemperature().catch(() => ({ main: null })));
            } else {
                promises.push(Promise.resolve(this.cachedCpuTemp || { main: null }));
            }

            // Only get graphics if cache is stale
            if (this.shouldUpdateCache()) {
                promises.push(si.graphics().catch(() => ({ controllers: [{}] })));
            } else {
                promises.push(Promise.resolve(this.cachedGraphics || { controllers: [{}] }));
            }

            const [currentLoad, memory, cpuTemp, graphics] = await Promise.all(promises);

            // Update caches if we got fresh data
            if (this.shouldUpdateCpuTempCache() && cpuTemp) {
                this.cachedCpuTemp = cpuTemp;
                this.lastCpuTempUpdate = Date.now();
            }
            if (this.shouldUpdateCache() && graphics) {
                this.cachedGraphics = graphics;
                this.lastCacheUpdate = Date.now();
            }

            // Get additional GPU data for utilization and temperature
            let gpuData = null;
            try {
                // Try to get GPU utilization data specifically
                gpuData = await si.graphics();
            } catch (gpuError) {
                console.warn('GPU data collection failed:', gpuError);
            }

            // LHM Integration Note: Storage and network stats removed for simplified pipeline

            // Process CPU usage with smoothing
            const cpuUsage = currentLoad.currentLoad || 0;
            this.cpuLoadArray.push(cpuUsage);
            if (this.cpuLoadArray.length > this.maxCpuSamples) {
                this.cpuLoadArray.shift();
            }
            const smoothedCpu = this.cpuLoadArray.reduce((a, b) => a + b, 0) / this.cpuLoadArray.length;

            // Process memory
            const memoryUsage = ((memory.used / memory.total) * 100) || 0;
            const availableGB = Math.round(memory.available / (1024 * 1024 * 1024) * 10) / 10;

            // Process GPU basic info with better error handling
            const controller = graphics.controllers[0] || {};
            let gpuUsage = 0;
            let gpuTemperature = null;
            
            // LHM Integration Note: Legacy GPU usage detection removed, LHM handles GPU monitoring
            if (this.lhmConfig.enabled && this.lhmConfig.debugMode) {
                console.log('🎮 DEBUG: GPU controller info (legacy detection disabled):', { 
                    vendor: controller.vendor, 
                    model: controller.model
                });
            }
            gpuUsage = 0; // Will be populated by LHM integration
            
            // Get GPU temperature from any available source
            if (controller.temperatureGpu) {
                gpuTemperature = controller.temperatureGpu;
            } else if (controller.temperature) {
                gpuTemperature = controller.temperature;
            } else if (gpuData && gpuData.controllers && gpuData.controllers[0]) {
                const gpuController = gpuData.controllers[0];
                gpuTemperature = gpuController.temperatureGpu || gpuController.temperature || null;
            }

            // Storage and network processing removed for LHM-optimized pipeline

            // Get CPU temperature from systeminformation (legacy fallback - LHM handles temps)
            let finalCpuTemp = cpuTemp.main ? Math.round(cpuTemp.main * 10) / 10 : null;
            if (this.lhmConfig.enabled && this.lhmConfig.debugMode) {
                console.log('🌡️ DEBUG: CPU temp from si.cpuTemperature() (LHM will override):', finalCpuTemp);
            }

            return {
                cpu: {
                    usage: Math.round(smoothedCpu * 10) / 10,
                    cores: currentLoad.cpus ? currentLoad.cpus.length : os.cpus().length,
                    temperature: this.platform === 'win32' ? finalCpuTemp : null
                },
                memory: {
                    usage: Math.round(memoryUsage * 10) / 10,
                    available: availableGB,
                    total: Math.round(memory.total / (1024 * 1024 * 1024) * 10) / 10
                },
                gpu: {
                    vendor: controller.vendor || 'Unknown',
                    model: controller.model || 'Unknown',
                    vram: controller.vram || 0,
                    usage: this.platform === 'win32' ? Math.round(gpuUsage * 10) / 10 : null,
                    temperature: this.platform === 'win32' && gpuTemperature ? Math.round(gpuTemperature * 10) / 10 : null
                },
                system: {
                    uptime: Math.round(os.uptime() / 3600 * 10) / 10,
                    platform: this.platform
                }
            };

        } catch (error) {
            console.error('Failed to get core stats:', error);
            throw error;
        }
    }

    // Legacy getOptionalStatsAsync method removed - LHM integration handles CPU/GPU monitoring

    // Legacy CPU temperature and performance counter methods removed - LHM integration handles CPU monitoring

    /**
     * Utility function for clamping values
     */
    clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }



    // Legacy GPU detection methods removed - LHM integration handles GPU monitoring





    /**
     * Update system statistics (enhanced version)
     */
    async updateSystemStats() {
        try {
            // Collect comprehensive stats
            const enhancedStats = await this.collectEnhancedStats();

            // Update cache
            this.lastStats = enhancedStats;

            // Emit enhanced stats for new system, legacy format for compatibility

            this.eventEmitter.emit('system-stats', {
                cpu: enhancedStats.cpu.usage,
                memory: enhancedStats.memory.usage,
                timestamp: enhancedStats.timestamp
            });
            
            // Emit full enhanced stats for new features
            this.eventEmitter.emit('enhanced-stats', enhancedStats);

            return enhancedStats;

        } catch (error) {
            console.error('Failed to update enhanced system stats:', error);
            
            // Fallback to basic stats collection
            try {
                const basicStats = await this.getBasicStats();
                this.eventEmitter.emit('system-stats', basicStats);
                return basicStats;
            } catch (fallbackError) {
                console.error('Fallback stats collection also failed:', fallbackError);
            return this.lastStats;
            }
        }
    }

    /**
     * Fallback basic stats collection (original functionality)
     */
    async getBasicStats() {
        const cpuLoad = await si.currentLoad();
        const cpuUsage = cpuLoad.currentLoad || 0;
        const memoryInfo = await si.mem();
        const memoryUsage = ((memoryInfo.used / memoryInfo.total) * 100) || 0;

        // Smooth CPU readings
        this.cpuLoadArray.push(cpuUsage);
        if (this.cpuLoadArray.length > this.maxCpuSamples) {
            this.cpuLoadArray.shift();
        }
        const smoothedCpu = this.cpuLoadArray.reduce((a, b) => a + b, 0) / this.cpuLoadArray.length;

        return {
            cpu: Math.round(smoothedCpu * 10) / 10,
            memory: Math.round(memoryUsage * 10) / 10,
            timestamp: Date.now()
        };
    }



    /**
     * Get current system statistics
     */
    async getCurrentStats() {
        try {
            // If monitoring is active, return cached stats
            if (this.isMonitoring) {
                return this.lastStats;
            }

            // Otherwise, get fresh stats
            return await this.updateSystemStats();

        } catch (error) {
            console.error('Failed to get current stats:', error);
            throw new Error(`Stats retrieval failed: ${error.message}`);
        }
    }

    /**
     * Get detailed system information
     */
    async getDetailedSystemInfo() {
        try {
            const [
                cpu,
                memory,
                osInfo,
                system,
                diskLayout,
                networkInterfaces
            ] = await Promise.all([
                si.cpu(),
                si.mem(),
                si.osInfo(),
                si.system(),
                si.diskLayout(),
                si.networkInterfaces()
            ]);

            return {
                cpu: {
                    manufacturer: cpu.manufacturer,
                    brand: cpu.brand,
                    speed: cpu.speed,
                    cores: cpu.cores,
                    physicalCores: cpu.physicalCores,
                    processors: cpu.processors
                },
                memory: {
                    total: memory.total,
                    free: memory.free,
                    used: memory.used,
                    active: memory.active,
                    available: memory.available
                },
                os: {
                    platform: osInfo.platform,
                    distro: osInfo.distro,
                    release: osInfo.release,
                    arch: osInfo.arch,
                    hostname: osInfo.hostname
                },
                system: {
                    manufacturer: system.manufacturer,
                    model: system.model,
                    version: system.version,
                    sku: system.sku
                },
                storage: diskLayout.map(disk => ({
                    name: disk.name,
                    type: disk.type,
                    size: disk.size,
                    interfaceType: disk.interfaceType
                })),
                network: networkInterfaces.filter(iface => !iface.internal).map(iface => ({
                    iface: iface.iface,
                    type: iface.type,
                    speed: iface.speed,
                    mac: iface.mac
                }))
            };

        } catch (error) {
            console.error('Failed to get detailed system info:', error);
            throw new Error(`System info retrieval failed: ${error.message}`);
        }
    }

    // ===== LHM (LibreHardwareMonitor) Integration =====

    /**
     * Read all sensors from LibreHardwareMonitor via WMI with intelligent caching
     */
    async readLhmSensors() {
        return new Promise((resolve, reject) => {
            this.attemptLhmSensorQuery()
                .then(resolve)
                .catch(reject);
        });
    }

    getActiveLhmNamespace() {
        return this.lhmNamespaces[this.lhmNamespaceIndex] || this.lhmNamespaces[0];
    }

    setActiveLhmNamespace(namespace) {
        const idx = this.lhmNamespaces.indexOf(namespace);
        if (idx >= 0) {
            this.lhmNamespaceIndex = idx;
        }
    }

    async attemptLhmSensorQuery() {
        if (!this.lhmConfig.enabled) {
            throw new Error('LHM not enabled on this platform');
        }

        if (this.lhmState.consecutiveFailures >= this.lhmConfig.maxConsecutiveFailures) {
            throw new Error('LHM disabled due to consecutive failures');
        }

        const namespaces = this.lhmNamespaces;
        const startIndex = this.lhmNamespaceIndex;
        let lastError = null;

        for (let attempt = 0; attempt < namespaces.length; attempt++) {
            const namespace = namespaces[(startIndex + attempt) % namespaces.length];
            try {
                const sensors = await this.queryLhmNamespace(namespace);
                if (Array.isArray(sensors) && sensors.length > 0) {
                    this.setActiveLhmNamespace(namespace);
                    return sensors;
                }
                lastError = new Error(`No sensors received from ${namespace}`);
            } catch (error) {
                lastError = error;
                if (this.lhmConfig.debugMode) {
                    console.warn(`🔧 DEBUG: LHM query failed for ${namespace}:`, error.message);
                }
            }
        }

        this.lhmState.consecutiveFailures++;
        throw lastError || new Error('LHM sensors unavailable');
    }

    queryLhmNamespace(namespace) {
        return new Promise((resolve, reject) => {
            // Use cached data only if it matches namespace and is fresh
            if (this.cachedLhmData && this.cachedLhmNamespace === namespace &&
                !this.shouldUpdateLhmCache() && this.cachedLhmData.length > 0) {
                if (this.lhmConfig.debugMode) {
                    console.log('🔧 DEBUG: Using cached LHM data with', this.cachedLhmData.length, 'sensors from', namespace);
                }
                resolve(this.cachedLhmData);
                return;
            }

            const psScript = `
                try {
                    Get-CimInstance -Namespace ${namespace} -ClassName Sensor -ErrorAction Stop | 
                    Select-Object Name, SensorType, Hardware, Value | 
                    ConvertTo-Json -Compress
                } catch {
                    Write-Error "LHM_ERROR: $_"
                }
            `;

            execFile('powershell', ['-NoProfile', '-Command', psScript], {
                windowsHide: true,
                timeout: this.lhmConfig.queryTimeoutMs
            }, (error, stdout, stderr) => {
                if (error) {
                    reject(error);
                    return;
                }

                if (stderr && stderr.includes('LHM_ERROR')) {
                    reject(new Error(`LHM WMI namespace not available: ${namespace}`));
                    return;
                }

                try {
                    let sanitized = stdout;
                    if (typeof sanitized === 'string') {
                        // Replace non-JSON numeric tokens produced by PowerShell (NaN/Infinity)
                        sanitized = sanitized
                            .replace(/:NaN/gi, ':null')
                            .replace(/:Infinity/gi, ':null')
                            .replace(/:-Infinity/gi, ':null');
                    }

                    const sensors = JSON.parse(sanitized);
                    const sensorArray = Array.isArray(sensors)
                        ? sensors
                        : (sensors && typeof sensors === 'object') ? [sensors] : [];

                    if (this.lhmConfig.debugMode && sensorArray.length === 0) {
                        console.log(`⚠️ No LHM sensors received from ${namespace}`);
                    }

                    this.lhmState.lastSensorData = sensorArray;
                    this.lhmState.lastSuccessfulQuery = Date.now();
                    this.lhmState.consecutiveFailures = 0;
                    this.lhmState.isAvailable = sensorArray.length > 0;

                    if (sensorArray.length > 0) {
                        this.cachedLhmData = sensorArray;
                        this.cachedLhmNamespace = namespace;
                        this.lastLhmUpdate = Date.now();
                        if (this.lhmConfig.debugMode) {
                            console.log(`🔧 DEBUG: LHM cached ${sensorArray.length} sensors from ${namespace}`);
                        }
                    }

                    resolve(sensorArray);
                } catch (parseError) {
                    if (this.lhmConfig.debugMode) {
                        console.error('🔍 LHM JSON parse error:', parseError.message);
                        console.error('🔍 Raw stdout:', stdout);
                    }
                    reject(parseError);
                }
            });
        });
    }

    /**
     * Map LHM sensor data to our stat structure
     */
    mapLhmToStats(sensors) {
        const stats = {
            cpu: { usage: null, temperature: null },
            gpu: { usage: null, temperature: null }
        };

        console.log(`🔧 DEBUG: Mapping ${sensors.length} LHM sensors to stats`);
        if (this.lhmConfig.debugMode && sensors.length > 0) {
            console.log('🔧 DEBUG: Available sensors:', sensors.map(s => `${s.Name} (${s.SensorType})`).slice(0, 10));
        }

        try {
            // CPU Load - find first matching CPU Total load sensor
            const cpuLoadSensor = sensors.find(sensor => 
                sensor.SensorType === 'Load' && 
                this.lhmSensorPriority.cpuLoad.some(name => 
                    sensor.Name && sensor.Name.includes(name)
                )
            );
            if (cpuLoadSensor && cpuLoadSensor.Value !== null) {
                stats.cpu.usage = this.clampPercentage(cpuLoadSensor.Value);
                console.log(`🔧 DEBUG: Found CPU load sensor "${cpuLoadSensor.Name}": ${cpuLoadSensor.Value}%`);
            } else {
                console.log('🔧 DEBUG: No CPU load sensor found in LHM data');
            }

            const isValidTemperature = (value) => {
                return typeof value === 'number' &&
                    Number.isFinite(value) &&
                    value > 0 &&
                    value < 200;
            };

            // CPU Temperature - find highest priority available CPU temp sensor
            for (const priorityName of this.lhmSensorPriority.cpuTemp) {
                const tempSensor = sensors.find(sensor => 
                    sensor.SensorType === 'Temperature' && 
                    sensor.Name && sensor.Name.includes(priorityName)
                );
                if (tempSensor && isValidTemperature(tempSensor.Value)) {
                    stats.cpu.temperature = Math.round(tempSensor.Value);
                    console.log(`🔧 DEBUG: Found CPU temp sensor "${tempSensor.Name}": ${tempSensor.Value}°C`);
                    break; // Use highest priority found
                }
            }

            // Fallback: any temperature sensor that looks CPU-related
            if (stats.cpu.temperature === null) {
                const fallbackCpuTemp = sensors.find(sensor =>
                    sensor.SensorType === 'Temperature' &&
                    sensor.Name &&
                    !/gpu/i.test(sensor.Name) &&
                    isValidTemperature(sensor.Value)
                );
                if (fallbackCpuTemp) {
                    stats.cpu.temperature = Math.round(fallbackCpuTemp.Value);
                    console.log(`🔧 DEBUG: Fallback CPU temp sensor "${fallbackCpuTemp.Name}": ${fallbackCpuTemp.Value}°C`);
                }
            }

            // GPU Load - find first matching GPU load sensor
            const gpuLoadSensor = sensors.find(sensor => 
                sensor.SensorType === 'Load' && 
                this.lhmSensorPriority.gpuLoad.some(name => 
                    sensor.Name && sensor.Name.includes(name)
                )
            );
            if (gpuLoadSensor && gpuLoadSensor.Value !== null) {
                stats.gpu.usage = this.clampPercentage(gpuLoadSensor.Value);
                console.log(`🔧 DEBUG: Found GPU load sensor "${gpuLoadSensor.Name}": ${gpuLoadSensor.Value}%`);
            } else {
                console.log('🔧 DEBUG: No GPU load sensor found in LHM data');
            }

            // GPU Temperature - find first matching GPU temp sensor
            for (const priorityName of this.lhmSensorPriority.gpuTemp) {
                const tempSensor = sensors.find(sensor => 
                    sensor.SensorType === 'Temperature' && 
                    sensor.Name && sensor.Name.includes(priorityName)
                );
                if (tempSensor && tempSensor.Value !== null) {
                    stats.gpu.temperature = Math.round(tempSensor.Value);
                    console.log(`🔧 DEBUG: Found GPU temp sensor "${tempSensor.Name}": ${tempSensor.Value}°C`);
                    break; // Use first found
                }
            }

            // Minimal logging for successful data collection
            if (this.lhmConfig.debugMode && stats.gpu.temperature !== null) {
                console.log('✅ LHM stats collected:', {
                    cpu: `${Math.round(stats.cpu.usage)}% / ${stats.cpu.temperature}°C`,
                    gpu: `${Math.round(stats.gpu.usage)}% / ${stats.gpu.temperature}°C`
                });
            }

        } catch (error) {
            console.error('❌ Error mapping LHM sensors:', error);
        }

        return stats;
    }

    /**
     * Apply EMA smoothing to a metric
     */
    applyEmaSmoothing(newValue, currentEma, alpha = 0.3) {
        if (newValue === null || newValue === undefined) {
            return currentEma;
        }
        if (currentEma === null || currentEma === undefined) {
            return newValue;
        }
        return alpha * newValue + (1 - alpha) * currentEma;
    }

    /**
     * Clamp percentage values to [0, 100] range
     */
    clampPercentage(value) {
        if (value === null || value === undefined) return null;
        return Math.max(0, Math.min(100, value));
    }

    /**
     * Collect LHM-enhanced stats with fallback to systeminformation
     */
    async collectLhmEnhancedStats() {
        const stats = {
            cpu: { usage: 0, temperature: null },
            memory: { usage: 0 },
            gpu: { usage: null, temperature: null },
            system: { uptime: os.uptime(), platform: this.platform },
            timestamp: Date.now()
        };

        try {
            // Always collect memory via systeminformation (reliable)
            const memory = await si.mem();
            stats.memory.usage = ((memory.used / memory.total) * 100) || 0;
            console.log(`🔧 DEBUG: Memory - Used: ${Math.round(memory.used / 1024 / 1024 / 1024 * 100) / 100}GB, Total: ${Math.round(memory.total / 1024 / 1024 / 1024 * 100) / 100}GB, Usage: ${Math.round(stats.memory.usage)}%`);

            // Try LHM first for CPU/GPU metrics
            if (this.lhmConfig.enabled) {
                try {
                    const sensors = await this.readLhmSensors();
                    const lhmStats = this.mapLhmToStats(sensors);

                    // Apply EMA smoothing and update state
                    if (lhmStats.cpu.usage !== null) {
                        this.lhmState.emaState.cpuUsage = this.applyEmaSmoothing(
                            lhmStats.cpu.usage, 
                            this.lhmState.emaState.cpuUsage, 
                            this.lhmState.emaState.alpha
                        );
                        stats.cpu.usage = this.clampPercentage(this.lhmState.emaState.cpuUsage);
                        this.lhmState.lastGoodValues.cpuUsage = stats.cpu.usage;
                    }

                    if (lhmStats.cpu.temperature !== null) {
                        this.lhmState.emaState.cpuTemp = this.applyEmaSmoothing(
                            lhmStats.cpu.temperature, 
                            this.lhmState.emaState.cpuTemp, 
                            this.lhmState.emaState.alpha
                        );
                        stats.cpu.temperature = Math.round(this.lhmState.emaState.cpuTemp);
                        this.lhmState.lastGoodValues.cpuTemp = stats.cpu.temperature;
                    }

                    if (lhmStats.gpu.usage !== null) {
                        this.lhmState.emaState.gpuUsage = this.applyEmaSmoothing(
                            lhmStats.gpu.usage, 
                            this.lhmState.emaState.gpuUsage, 
                            this.lhmState.emaState.alpha
                        );
                        stats.gpu.usage = this.clampPercentage(this.lhmState.emaState.gpuUsage);
                        this.lhmState.lastGoodValues.gpuUsage = stats.gpu.usage;
                    }

                    if (lhmStats.gpu.temperature !== null) {
                        this.lhmState.emaState.gpuTemp = this.applyEmaSmoothing(
                            lhmStats.gpu.temperature, 
                            this.lhmState.emaState.gpuTemp, 
                            this.lhmState.emaState.alpha
                        );
                        stats.gpu.temperature = Math.round(this.lhmState.emaState.gpuTemp);
                        this.lhmState.lastGoodValues.gpuTemp = stats.gpu.temperature;
                    }

                } catch (lhmError) {
                    // LHM failed - handle gracefully
                    this.lhmState.consecutiveFailures++;
                    this.lhmState.isAvailable = false;
                    
                    console.warn(`🔧 DEBUG: LHM collection failed (attempt ${this.lhmState.consecutiveFailures}):`, lhmError.message);
                    console.log('🔧 DEBUG: Falling back to systeminformation for CPU/GPU data');
                    
                    // Use last good values if available
                    if (this.lhmState.lastGoodValues.cpuUsage !== null) {
                        stats.cpu.usage = this.lhmState.lastGoodValues.cpuUsage;
                    }
                    if (this.lhmState.lastGoodValues.cpuTemp !== null) {
                        stats.cpu.temperature = this.lhmState.lastGoodValues.cpuTemp;
                    }
                    if (this.lhmState.lastGoodValues.gpuUsage !== null) {
                        stats.gpu.usage = this.lhmState.lastGoodValues.gpuUsage;
                    }
                    if (this.lhmState.lastGoodValues.gpuTemp !== null) {
                        stats.gpu.temperature = this.lhmState.lastGoodValues.gpuTemp;
                    }
                }
            }

            // Fallback to systeminformation for CPU usage if LHM didn't provide it
            if (stats.cpu.usage === 0 || stats.cpu.usage === null) {
                try {
                    console.log('🔧 DEBUG: Using systeminformation fallback for CPU usage');
                    const currentLoad = await si.currentLoad();
                    stats.cpu.usage = currentLoad.currentLoad || 0;
                    console.log(`🔧 DEBUG: systeminformation CPU usage: ${Math.round(stats.cpu.usage)}%`);
                } catch (siError) {
                    console.warn('🔧 DEBUG: Systeminformation CPU fallback failed:', siError.message);
                }
            }
            
            // Fallback to systeminformation for GPU temperature if LHM didn't provide it (common on iGPUs)
            if (stats.gpu && stats.gpu.temperature === null) {
                try {
                    const graphics = await si.graphics();
                    if (graphics.controllers && graphics.controllers[0] && graphics.controllers[0].temperatureGpu) {
                        stats.gpu.temperature = Math.round(graphics.controllers[0].temperatureGpu);
                        console.log('🔧 DEBUG: Using systeminformation for GPU temp:', stats.gpu.temperature);
                    } else {
                        console.log('🔧 DEBUG: GPU temperature not available via systeminformation (common on integrated GPUs)');
                    }
                } catch (siError) {
                    if (this.lhmConfig.debugMode) {
                        console.log('🔄 systeminformation GPU temp query failed:', siError.message);
                    }
                }
            }

        } catch (error) {
            console.error('❌ Critical error in collectLhmEnhancedStats:', error);
            // Return basic fallback
            try {
                console.log('🔧 DEBUG: Using emergency fallback data collection');
                const [currentLoad, memory] = await Promise.all([
                    si.currentLoad(),
                    si.mem()
                ]);
                stats.cpu.usage = currentLoad.currentLoad || 0;
                stats.memory.usage = ((memory.used / memory.total) * 100) || 0;
                console.log(`🔧 DEBUG: Emergency fallback - CPU: ${Math.round(stats.cpu.usage)}%, Memory: ${Math.round(stats.memory.usage)}%`);
            } catch (fallbackError) {
                console.error('❌ Complete fallback failed:', fallbackError);
            }
        }

        // Final debug summary
        console.log(`🔧 DEBUG: Final stats - CPU: ${Math.round(stats.cpu.usage || 0)}%, CPU Temp: ${stats.cpu.temperature || 'N/A'}°C, Memory: ${Math.round(stats.memory.usage || 0)}%, GPU: ${Math.round(stats.gpu.usage || 0)}%, GPU Temp: ${stats.gpu.temperature || 'N/A'}°C`);

        return stats;
    }

    /**
     * Get system performance summary (LHM-optimized, storage/network removed)
     */
    async getPerformanceSummary() {
        try {
            const [
                currentLoad,
                memory,
                processes
            ] = await Promise.all([
                si.currentLoad(),
                si.mem(),
                si.processes()
            ]);

            return {
                cpu: {
                    usage: currentLoad.currentLoad,
                    loadAvg: currentLoad.avgLoad,
                    cores: currentLoad.cpus.map(cpu => ({
                        load: cpu.load,
                        loadUser: cpu.loadUser,
                        loadSystem: cpu.loadSystem
                    }))
                },
                memory: {
                    usagePercent: (memory.used / memory.total) * 100,
                    totalGB: Math.round(memory.total / (1024 * 1024 * 1024) * 10) / 10,
                    usedGB: Math.round(memory.used / (1024 * 1024 * 1024) * 10) / 10,
                    freeGB: Math.round(memory.free / (1024 * 1024 * 1024) * 10) / 10
                },
                processes: {
                    running: processes.running,
                    blocked: processes.blocked,
                    sleeping: processes.sleeping,
                    top: processes.list.slice(0, 5).map(proc => ({
                        name: proc.name,
                        cpu: proc.cpu,
                        memory: proc.memory
                    }))
                }
            };

        } catch (error) {
            console.error('Failed to get performance summary:', error);
            throw new Error(`Performance summary failed: ${error.message}`);
        }
    }

    /**
     * Check if monitoring is active
     */
    isActive() {
        return this.isMonitoring;
    }

    /**
     * Update monitoring interval
     */
    updateInterval(newInterval) {
        if (newInterval < 100 || newInterval > 10000) {
            throw new Error('Interval must be between 100ms and 10000ms');
        }

        this.updateInterval = newInterval;
        
        if (this.isMonitoring) {
            // Restart monitoring with new interval
            this.stopMonitoring();
            this.startMonitoring(newInterval);
        }

        console.log(`Monitoring interval updated to ${newInterval}ms`);
    }

    /**
     * Get monitoring status
     */
    getStatus() {
        return {
            isMonitoring: this.isMonitoring,
            interval: this.updateInterval,
            lastUpdate: this.lastStats.timestamp,
            lastStats: this.lastStats
        };
    }
}

module.exports = SystemMonitor;