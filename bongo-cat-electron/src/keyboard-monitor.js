// The keys of the whole system come from key-listener.js: the uiohook-napi library, inside the app itself

// Longest wait before the system starts repeating a held key is about 1 second
const KEY_REPEAT_WINDOW_MS = 1100;

const MODIFIER_KEYS = new Set([
    'LEFT CTRL', 'RIGHT CTRL', 'LEFT ALT', 'RIGHT ALT',
    'LEFT SHIFT', 'RIGHT SHIFT', 'LEFT META', 'RIGHT META',
    'CAPS LOCK', 'FN'
]);
// Keys that take typed text back
const CORRECTION_KEYS = new Set(['BACKSPACE', 'DELETE']);

/**
 * Keyboard Monitor for WPM Calculation
 * Tracks typing activity and calculates words per minute
 */
class KeyboardMonitor {
    /** options.createListener replaces the real listening, for tests */
    constructor(eventEmitter, options = {}) {
        // The library is loaded only here: when its file is gone the app still starts and says what is wrong
        this.createListener = options.createListener || (() => new (require('./key-listener').KeyListener)());
        this.eventEmitter = eventEmitter;
        this.keyboardListener = null;
        this.isMonitoring = false;
        this.platform = process.platform;
        
        // WPM calculation data - FAST RESPONSE LIKE PYTHON APP
        this.keystrokes = [];
        this.maxKeystrokeAge = 60000; // 60 seconds for WPM calculation
        this.wpmUpdateInterval = 80; // 12 FPS like Python app (was 1000ms)
        this.wpmTimer = null;
        
        // Typing session data
        this.keysPressed = 0; // Since the app was started; restarting the listener does not clear it
        this.lastEmittedStats = null;
        this.lastEmittedAt = 0;
        this.currentSession = {
            startTime: null,
            totalKeystrokes: 0,
            currentWPM: 0,
            lastKeystrokeTime: 0
        };
        
        // KEYPRESS-DRIVEN ANIMATION SYSTEM
        this.lastWPMUpdate = 0;
        this.wpmUpdateThrottle = 50; // Very fast updates during typing (was 500ms)
        this.idleTimeout = 1000; // 1 second idle timeout for animations (paws go idle)
        this.streakIdleTimeout = 3000; // 3 seconds idle timeout for streak reset (more forgiving)
        this.typingActive = false; // Track active typing state
        
        // SIMPLIFIED: Animation state machine for keypress-driven animations
        this.animationFrames = ['LEFT_PAW', 'RIGHT_PAW']; // Just 2 frames: alternate left/right
        this.currentFrameIndex = 0; // Start with LEFT_PAW
        this.lastAnimationFrame = 'LEFT_PAW';
        this.animationIdleTimeout = 1000; // Return to idle after 1 second
        
        // Keys currently held down, with the time of their latest DOWN event
        this.heldKeys = new Map();
        
        // CONTINUOUS TYPING DURATION TRACKING for effects and happy face
        this.continuousTypingStartTime = null; // When current continuous session started
        this.lastTypingTime = 0; // Timestamp of last keystroke
        this.continuousTypingThresholds = {
            effects: 5000,    // 5 seconds for click effects (TYPING_FAST)
            happyFace: 10000  // 10 seconds for happy face (STREAK_ON)
        };
        this.effectsActive = false;   // Track if effects are currently active
        this.happyFaceActive = false; // Track if happy face is currently active
        
        // Fallback mode flag
        this.fallbackMode = false;
        this.permissionStatus = {
            state: 'unknown',
            reason: null,
            error: null,
            message: null,
            lastUpdated: null
        };

        
        console.log('Keyboard Monitor initialized');
    }

    /**
     * Start keyboard monitoring
     */
    async startMonitoring() {
        try {
            if (this.isMonitoring) {
                console.log('Keyboard monitoring already active');
                return { success: true };
            }

            console.log('Starting keyboard monitoring...');
            console.log('⚠️ Note: Keyboard monitoring may require elevated permissions on Windows');

            // Use global keyboard listener for real keystroke detection
    
            
            try {
                this.keyboardListener = this.createListener();
                this.keyboardListener.addListener((event) => {
                    this.handleKeyEvent(event);
                });
            } catch (error) {
                // The library's file is gone (an antivirus) or the system refused: say so, instead of a cat that never taps
                console.error('Keyboard listening could not start:', error.message);
                this.keyboardListener = null;
                this.emitPermissionStatus({
                    state: 'error',
                    reason: 'listener-failed',
                    error: error.message,
                    message: 'Listening to the keyboard could not start.'
                });
                return { success: false, reason: 'listener-failed' };
            }

            // Set up key event handlers
            this.setupKeyEventHandlers();

            // Start WPM calculation timer
            this.startWPMCalculation();

            // Reset session data
            this.resetSession();

            this.fallbackMode = false;
            this.isMonitoring = true;
            this.emitPermissionStatus({
                state: 'ready',
                reason: null,
                error: null,
                message: null
            });
            console.log('✅ Keyboard monitoring started successfully');
            console.log('🧪 Test: Type something to see if WPM detection works...');

            return { success: true };

        } catch (error) {
            console.error('❌ Failed to start keyboard monitoring:', error);
            console.error('💡 Possible solutions:');
            console.error('   1. Run Electron app as administrator');
            console.error('   2. Check Windows permissions for global key listening');
            console.error('   3. Ensure antivirus is not blocking the app');
            throw new Error(`Keyboard monitoring failed: ${error.message}`);
        }
    }

    /**
     * Stop keyboard monitoring
     */
    async stopMonitoring() {
        try {
            if (!this.isMonitoring) {
                console.log('Keyboard monitoring not active');
                return { success: true };
            }

            console.log('Stopping keyboard monitoring...');

            // Stop global keyboard listener
            if (this.keyboardListener && this.keyboardListener.kill) {
                this.keyboardListener.kill();
                this.keyboardListener = null;
            }

        // Stop WPM timer
        if (this.wpmTimer) {
            clearInterval(this.wpmTimer);
            this.wpmTimer = null;
        }
        
            this.isMonitoring = false;
            this.fallbackMode = false;
            console.log('Keyboard monitoring stopped');

            return { success: true };

        } catch (error) {
            console.error('Failed to stop keyboard monitoring:', error);
            throw new Error(`Keyboard monitoring stop failed: ${error.message}`);
        }
    }

    async retryMonitoring() {
        console.log('Retrying keyboard monitoring after permission update...');
        await this.stopMonitoring();
        this.emitPermissionStatus({
            state: 'retrying',
            reason: this.permissionStatus.reason,
            error: null,
            message: 'Checking keyboard access...'
        });
        return this.startMonitoring();
    }

    /**
     * Setup keyboard event handlers - now using global keyboard listener
     */
    setupKeyEventHandlers() {
        
        // Event handlers are set up in the keyboardListener.addListener() call
    }

    emitPermissionStatus(update = {}) {
        const mergedStatus = {
            state: update.state || this.permissionStatus.state,
            reason: update.reason !== undefined ? update.reason : this.permissionStatus.reason,
            error: update.error !== undefined ? update.error : this.permissionStatus.error,
            message: update.message !== undefined ? update.message : this.permissionStatus.message,
            lastUpdated: Date.now()
        };

        this.permissionStatus = mergedStatus;

        if (this.eventEmitter && typeof this.eventEmitter.emit === 'function') {
            this.eventEmitter.emit('keyboard-permission-required', {
                platform: this.platform,
                ...mergedStatus
            });
        }
    }

    getPermissionStatus() {
        return { ...this.permissionStatus, platform: this.platform };
    }

    /**
     * Enhanced error handling and permission guidance
     */
    handlePermissionError(error) {
        console.error('🚫 Keyboard monitoring start error:', error.message);

        const classification = this.classifyStartError(error);

        this.emitPermissionStatus({
            state: classification.state,
            reason: classification.reason,
            error: classification.error,
            message: classification.message
        });

        this.enableFallbackMode({
            reason: classification.reason,
            message: classification.message
        });
    }

    /**
     * Trigger manual activity for testing
     */
    triggerActivity() {
        console.log('🎯 Manual activity triggered');
        this.manualActivityTrigger = true;
    }

    /**
     * Simulate typing activity when triggered manually
     */
    simulateTypingActivity() {
        console.log('⌨️ Typing activity detected');
        const now = Date.now();
        
        // Add a keystroke to the buffer
        this.keystrokes.push({
            timestamp: now
        });
        
        // Update session data
        this.currentSession.totalKeystrokes++;
        this.currentSession.lastKeystrokeTime = now;
        
        if (!this.currentSession.startTime) {
            this.currentSession.startTime = now;

        }
        
        // Calculate and emit WPM
        this.calculateAndEmitWPM();
    }

    /**
     * Handle a key event from the global listener.
     * Each key is tracked on its own, so overlapping keys all count.
     */
    handleKeyEvent({ name, state } = {}, now = Date.now()) {
        if (!this.isCountedKey(name)) {
            return;
        }

        if (state === 'UP') {
            this.heldKeys.delete(name);
            return;
        }
        if (state !== 'DOWN') {
            return;
        }

        // While a key is held the system keeps repeating DOWN. A long gap instead means
        // its UP event was lost (e.g. Win+L), so that DOWN is a new press.
        const lastDown = this.heldKeys.get(name);
        this.heldKeys.set(name, now);
        if (lastDown !== undefined && now - lastDown < KEY_REPEAT_WINDOW_MS) {
            return;
        }

        // For the typing statistics: that a key was pressed and whether it took something back. Never which key
        this.eventEmitter.emit('key-counted', { time: now, isCorrection: CORRECTION_KEYS.has(name) });
        this.handleKeyPress(now);
    }

    /**
     * Handle individual key press - IMMEDIATE RESPONSE LIKE PYTHON APP
     */
    handleKeyPress(now = Date.now()) {
        try {
            // Only the time is kept, never which key it was
            this.keystrokes.push({ timestamp: now });

            // Update session data
            this.keysPressed++;
            this.currentSession.totalKeystrokes++;
            this.currentSession.lastKeystrokeTime = now;
            
            // IMMEDIATE TYPING ACTIVATION - Like Python app
            if (!this.typingActive) {
                this.typingActive = true;
            }
            
            // CONTINUOUS TYPING DURATION TRACKING: Update timing and check thresholds
            this.updateContinuousTypingTracking(now);

            // KEYPRESS-DRIVEN ANIMATION: Advance to next frame on each keypress
            this.advanceAnimationFrame();

            // Set session start time if this is the first keystroke
            if (!this.currentSession.startTime) {
                this.currentSession.startTime = now;
            }

            // FAST WPM UPDATES during active typing - No throttling like Python app
            this.calculateAndEmitWPM();

            // Clean old keystrokes to prevent memory buildup
            this.cleanOldKeystrokes();

        } catch (error) {
            console.error('Error handling key press:', error);
        }
    }

    /**
     * Every key counts except modifiers on their own and mouse buttons
     */
    isCountedKey(name) {
        return typeof name === 'string' && name !== '' &&
            !MODIFIER_KEYS.has(name) && !name.startsWith('MOUSE');
    }

    /**
     * Start WPM calculation timer - FAST UPDATES LIKE PYTHON APP
     */
    startWPMCalculation() {
        if (this.wpmTimer) {
            clearInterval(this.wpmTimer);
        }
        
        this.wpmTimer = setInterval(() => {
            this.checkIdleTimeout(); // Check for idle state like Python app
            this.calculateAndEmitWPM();
            this.cleanOldKeystrokes();
        }, this.wpmUpdateInterval);
    }
    
    /**
     * Check for idle timeout - SEPARATE ANIMATION AND STREAK TIMEOUTS
     */
    checkIdleTimeout() {
        const now = Date.now();
        const timeSinceLastKey = now - this.currentSession.lastKeystrokeTime;
        
        // ANIMATION IDLE: Quick timeout for visual feedback (1 second)
        if (this.typingActive && timeSinceLastKey > this.idleTimeout) {
            this.typingActive = false;
            this.currentSession.currentWPM = 0;
            
            // KEYPRESS-DRIVEN ANIMATION: Return to idle animation frame
            this.resetAnimationToIdle();
            
            // Emit immediate idle state
            this.calculateAndEmitWPM();
            
            console.log('🎬 Animations went idle after 1 second pause');
        }
        
        // STREAK RESET: Longer timeout for streak persistence (3 seconds)
        if (this.continuousTypingStartTime && timeSinceLastKey > this.streakIdleTimeout) {
            console.log('⏱️ Streak reset after 3 second pause');
            this.resetContinuousTyping();
        }
    }

    /**
     * Calculate current WPM and emit update - RESPONSIVE LIKE PYTHON APP
     */
    calculateAndEmitWPM() {
        try {
            const now = Date.now();
            const rawWpm = this.calculateWPM(now);
            const timeSinceLastKey = now - (this.currentSession.lastKeystrokeTime || now);
            let wpm = rawWpm;

            if (!this.typingActive && timeSinceLastKey > this.idleTimeout) {
                wpm = 0;
                this.previousWPM = 0;
            }

            if (!Number.isFinite(wpm) || wpm < 0) {
                wpm = 0;
            }

            this.currentSession.currentWPM = wpm;

            // Emit typing stats with proper active state like Python app
            const statsData = {
                wpm: wpm,
                keysPressed: this.keysPressed,
                totalKeystrokes: this.currentSession.totalKeystrokes,
                sessionDuration: this.currentSession.startTime ? 
                    Math.round((now - this.currentSession.startTime) / 1000) : 0,
                lastKeystroke: this.currentSession.lastKeystrokeTime,
                isActive: this.typingActive || wpm > 0 // Treat non-zero WPM as active
            };
            
            // This runs 12 times a second, but listeners only need to hear what changed.
            // Once a second it is repeated anyway, so that the cat's screen never keeps a stale number
            const signature = `${Math.round(wpm)}|${statsData.keysPressed}|${statsData.isActive}`;
            if (signature === this.lastEmittedStats && now - this.lastEmittedAt < 1000) return;
            this.lastEmittedStats = signature;
            this.lastEmittedAt = now;

            this.eventEmitter.emit('typing-stats', statsData);

        } catch (error) {
            console.error('❌ Error calculating WPM:', error);
        }
    }

    /**
     * Update continuous typing duration tracking and emit effects/happy face events
     */
    updateContinuousTypingTracking(now) {
        // Update last typing time
        this.lastTypingTime = now;
        
        // Start continuous typing session if not already started
        if (!this.continuousTypingStartTime) {
            this.continuousTypingStartTime = now;
            console.log('🏁 Continuous typing streak started! Type for 5s for effects, 10s for happy face');
        }
        
        // Calculate duration of continuous typing
        const duration = now - this.continuousTypingStartTime;
        
        // Check for 5-second threshold (effects)
        if (duration >= this.continuousTypingThresholds.effects && !this.effectsActive) {
            this.effectsActive = true;
            console.log('✨ 5 seconds of continuous typing - activating effects');
            
            // Emit event for effects activation
            this.eventEmitter.emit('typing-effects', {
                action: 'enable',
                duration: duration,
                timestamp: now
            });
        }
        
        // Check for 10-second threshold (happy face)
        if (duration >= this.continuousTypingThresholds.happyFace && !this.happyFaceActive) {
            this.happyFaceActive = true;
            console.log('😊 10 seconds of continuous typing - activating happy face');
            
            // Emit event for happy face activation
            this.eventEmitter.emit('typing-happy-face', {
                action: 'enable',
                duration: duration,
                timestamp: now
            });
        }
        
        // Debug logging for tracking progress
        if (duration > 1000 && duration % 1000 < 50) { // Log every second (with 50ms tolerance)
            const secondsTyped = Math.round(duration/1000);
            const effectsIn = Math.max(0, 5 - secondsTyped);
            const happyIn = Math.max(0, 10 - secondsTyped);
            
            if (secondsTyped < 5) {
                console.log(`⏱️ Continuous typing: ${secondsTyped}s (effects in ${effectsIn}s)`);
            } else if (secondsTyped < 10) {
                console.log(`⏱️ Continuous typing: ${secondsTyped}s (✨ effects active, happy face in ${happyIn}s)`);
            } else {
                console.log(`⏱️ Continuous typing: ${secondsTyped}s (✨ effects + 😊 happy face active)`);
            }
        }
    }

    /**
     * Reset continuous typing tracking
     */
    resetContinuousTyping() {
        const wasActive = this.effectsActive || this.happyFaceActive;
        
        this.continuousTypingStartTime = null;
        this.lastTypingTime = 0;
        
        // Reset effects if they were active
        if (this.effectsActive) {
            this.effectsActive = false;
            console.log('✨ Effects deactivated - typing stopped');
            this.eventEmitter.emit('typing-effects', {
                action: 'disable',
                timestamp: Date.now()
            });
        }
        
        // Reset happy face if it was active
        if (this.happyFaceActive) {
            this.happyFaceActive = false;
            console.log('😊 Happy face deactivated - typing stopped');
            this.eventEmitter.emit('typing-happy-face', {
                action: 'disable',
                timestamp: Date.now()
            });
        }
        
        if (wasActive) {
            console.log('🔄 Continuous typing session reset');
        }
    }

    /**
     * Single paw tap action on keypress (immediate down + up sequence)
     */
    advanceAnimationFrame() {
        // Determine which paw to use (alternate between left and right)
        const pawToUse = this.animationFrames[this.currentFrameIndex];
        
        // Send immediate paw tap sequence: paw down then both up
        this.eventEmitter.emit('animation-frame', {
            frame: pawToUse,
            frameIndex: this.currentFrameIndex,
            timestamp: Date.now(),
            action: 'single_tap' // Signal this is a single immediate tap
        });
        
        // Move to next paw for next keypress
        this.currentFrameIndex = (this.currentFrameIndex + 1) % this.animationFrames.length;
        this.lastAnimationFrame = pawToUse;
        
        console.log(`🎬 Single paw tap: ${pawToUse} (next will be ${this.animationFrames[this.currentFrameIndex]})`);
    }

    /**
     * Reset animation to idle state (both paws up)
     */
    resetAnimationToIdle() {
        // Reset to start of sequence but mark as idle
        this.currentFrameIndex = 0; // Reset to LEFT_PAW for next keypress
        this.lastAnimationFrame = 'IDLE'; // Special idle state
        
        // Emit idle animation frame
        this.eventEmitter.emit('animation-frame', {
            frame: this.lastAnimationFrame,
            frameIndex: this.currentFrameIndex,
            timestamp: Date.now(),
            isIdle: true
        });
        
        console.log(`🎬 Animation reset to idle - next keypress will be LEFT_PAW`);
    }

    /**
     * Calculate Words Per Minute - EXACT PYTHON APP ALGORITHM
     */
    calculateWPM(currentTime = Date.now()) {
        // Clean old keystrokes first
        this.cleanOldKeystrokes(currentTime);

        // Need at least 2 keystrokes like Python app
        if (this.keystrokes.length < 2) {
            return 0;
        }

        // PYTHON APP METHOD: Only use last 8 keystrokes for responsive calculation
        const recentKeystrokes = this.keystrokes.slice(-8);
        
        if (recentKeystrokes.length < 2) {
            return 0;
        }

        // Calculate time span from oldest to newest of recent keystrokes
        const oldestTime = recentKeystrokes[0].timestamp;
        const timeSpanMs = currentTime - oldestTime;
        const timeSpanSeconds = timeSpanMs / 1000;
        
        // Minimum time span like Python app (0.4 seconds)
        if (timeSpanSeconds < 0.1) {
            return 0;
        }

        // Industry standard WPM calculation: (keystrokes ÷ 5) ÷ time_in_minutes
        const keystrokeCount = recentKeystrokes.length;
        const charsPerWord = 5.0; // Standard definition
        const timeInMinutes = timeSpanSeconds / 60;
        const rawWPM = (keystrokeCount / charsPerWord) / timeInMinutes;
        
        // PYTHON APP SMOOTHING: Weighted average with previous WPM
        if (!this.previousWPM) {
            this.previousWPM = 0;
        }
        
        const alpha = 0.04; // smoothing factor (0-1), lower = smoother
        const previous = this.previousWPM || 0;
        const smoothedWPM = previous + alpha * (rawWPM - previous);
        
        // Cache for next calculation
        this.previousWPM = smoothedWPM;
        
        // Cap at maximum realistic WPM
        return Math.min(Math.round(smoothedWPM * 10) / 10, 200);
    }

    /**
     * Clean old keystrokes to maintain performance
     */
    cleanOldKeystrokes(currentTime = Date.now()) {
        const cutoffTime = currentTime - this.maxKeystrokeAge;
        this.keystrokes = this.keystrokes.filter(keystroke => 
            keystroke.timestamp > cutoffTime
        );
    }

    /**
     * Reset typing session
     */
    resetSession() {
        this.currentSession = {
            startTime: null,
            totalKeystrokes: 0,
            currentWPM: 0,
            lastKeystrokeTime: 0
        };
        this.keystrokes = [];
        this.typingActive = false; // Reset typing state
        this.previousWPM = 0; // Reset WPM smoothing cache
        
        this.heldKeys.clear();
        
        // Reset continuous typing tracking
        this.resetContinuousTyping();
        
        console.log('Typing session reset');
    }

    /**
     * Get current typing statistics
     */
    getCurrentStats() {
        const now = Date.now();
        const wpm = this.calculateWPM(now);
        
        return {
            wpm: wpm,
            keysPressed: this.keysPressed,
            totalKeystrokes: this.currentSession.totalKeystrokes,
            sessionDuration: this.currentSession.startTime ? 
                Math.round((now - this.currentSession.startTime) / 1000) : 0,
            lastKeystroke: this.currentSession.lastKeystrokeTime,
            isActive: this.isRecentlyActive(now),
            keystrokesInLastMinute: this.keystrokes.length
        };
    }

    /**
     * Check if user has typed recently
     */
    isRecentlyActive(currentTime = Date.now(), threshold = 5000) {
        return (currentTime - this.currentSession.lastKeystrokeTime) < threshold;
    }

    /**
     * Get detailed session analytics
     */
    getSessionAnalytics() {
        const now = Date.now();
        const stats = this.getCurrentStats();
        
        // Calculate typing rhythm (keystrokes per 10-second intervals)
        const rhythm = this.calculateTypingRhythm(now);
        
        // Calculate average WPM over session
        const sessionDuration = stats.sessionDuration;
        const averageWPM = sessionDuration > 0 ? 
            (stats.totalKeystrokes / sessionDuration) * 12 : 0; // 60 seconds / 5 chars per word

        return {
            ...stats,
            averageWPM: Math.round(averageWPM * 10) / 10,
            peakWPM: this.getPeakWPM(),
            typingRhythm: rhythm,
            accuracy: this.calculateTypingAccuracy()
        };
    }

    /**
     * Calculate typing rhythm (keystrokes in 10-second intervals)
     */
    calculateTypingRhythm(currentTime) {
        const intervals = [];
        const intervalDuration = 10000; // 10 seconds
        const maxIntervals = 6; // Last 60 seconds
        
        for (let i = 0; i < maxIntervals; i++) {
            const intervalEnd = currentTime - (i * intervalDuration);
            const intervalStart = intervalEnd - intervalDuration;
            
            const keystrokesInInterval = this.keystrokes.filter(keystroke =>
                keystroke.timestamp >= intervalStart && keystroke.timestamp < intervalEnd
            ).length;
            
            intervals.unshift(keystrokesInInterval);
        }
        
        return intervals;
    }

    /**
     * Get peak WPM in current session
     */
    getPeakWPM() {
        // This is a simplified implementation
        // In a more advanced version, you'd track WPM over time
        return this.currentSession.currentWPM;
    }

    /**
     * Calculate typing accuracy (simplified)
     */
    calculateTypingAccuracy() {
        // This is a placeholder - real accuracy would require
        // tracking actual text input vs intended text
        return 100; // Default to 100% for now
    }

    /**
     * Check if monitoring is active
     */
    isActive() {
        return this.isMonitoring;
    }

    /**
     * Enable fallback mode when global keyboard listener fails
     */
    enableFallbackMode(details = {}) {
        console.log('🔄 Enabling keyboard fallback mode');
        this.fallbackMode = true;

        if (!this.eventEmitter || typeof this.eventEmitter.emit !== 'function') {
            return;
        }

        const reason = details.reason || 'general';
        const message = details.message || this.buildFallbackMessage(reason);

        this.eventEmitter.emit('keyboard-fallback', {
            mode: 'fallback',
            platform: this.platform,
            reason,
            message,
            solutions: this.buildFallbackSolutions(reason)
        });
    }



    buildFallbackMessage(reason) {
        if (this.platform === 'darwin') {
            if (reason === 'helper-missing') {
                return 'The macOS keyboard helper is not present. Build the helper before packaging.';
            }
            if (reason === 'permission-denied') {
                return 'macOS blocked global key capture. Enable Input Monitoring and Accessibility permissions.';
            }
            return 'Keyboard monitoring is unavailable on macOS.';
        }

        return 'Global keyboard monitoring failed. Administrative permissions may be required.';
    }

    buildFallbackSolutions(reason) {
        if (this.platform === 'darwin') {
            if (reason === 'helper-missing') {
                return [
                    'Build the MacKeyServer helper on macOS (`npm run compile-mac`).',
                    'Copy the helper into node_modules before packaging.'
                ];
            }

            return [
                'Open System Settings > Privacy & Security.',
                'Grant access for Bongo Cat under Input Monitoring and Accessibility.',
                'Restart the app and press "Check Again".'
            ];
        }

        return [
            'Run the app with administrative privileges.',
            'Ensure antivirus software allows global key capture.',
            'Use Test WPM for manual input while permissions are unavailable.'
        ];
    }

    classifyStartError(error) {
        const message = (error?.message || '').toLowerCase();
        const code = error?.code || '';

        if (this.platform === 'darwin') {
            if (code === 'ENOENT' || message.includes('mackeyserver') || message.includes('no such file')) {
                return {
                    state: 'helper-missing',
                    reason: 'helper-missing',
                    message: 'MacKeyServer helper binary is missing.',
                    error: error.message
                };
            }

            if (message.includes('not permitted') || message.includes('permission') || message.includes('denied')) {
                return {
                    state: 'permission-required',
                    reason: 'permission-denied',
                    message: 'macOS requires Input Monitoring and Accessibility permissions.',
                    error: error.message
                };
            }

            return {
                state: 'error',
                reason: 'unknown',
                message: 'Keyboard monitoring failed on macOS.',
                error: error.message
            };
        }

        return {
            state: 'error',
            reason: 'general',
            message: 'Keyboard monitoring failed.',
            error: error.message
        };
    }







    /**
     * Get monitoring status
     */
    getStatus() {
        return {
            isMonitoring: this.isMonitoring,
            hasListener: this.keyboardListener !== null,
            isGlobalListener: this.keyboardListener && this.keyboardListener.kill !== undefined,
            fallbackMode: this.fallbackMode,
            sessionActive: this.currentSession.startTime !== null,
            currentWPM: this.currentSession.currentWPM,
            totalKeystrokes: this.currentSession.totalKeystrokes
        };
    }
}

module.exports = KeyboardMonitor;