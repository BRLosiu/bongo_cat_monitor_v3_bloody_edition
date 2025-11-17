// Using node-global-key-listener for global keyboard monitoring
const { GlobalKeyboardListener } = require('node-global-key-listener');

/**
 * Keyboard Monitor for WPM Calculation
 * Tracks typing activity and calculates words per minute
 */
class KeyboardMonitor {
    constructor(eventEmitter) {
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
        
        // PREVENT HELD KEY REPEATS: Simple cooldown system
        this.keyRepeatCooldown = new Map(); // Prevent rapid repeated triggers
        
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
                // Initialize the global keyboard listener
                this.keyboardListener = new GlobalKeyboardListener();
                
                // Add event listener for key down and up events
                this.keyboardListener.addListener((event, name) => {
                    if (event.state === 'DOWN') {
                        this.handleKeyDown({ name });
                    } else if (event.state === 'UP') {
                        this.handleKeyUp({ name });
                    }
                });
                

                
            } catch (error) {
                this.handlePermissionError(error);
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
            timestamp: now,
            key: 'MANUAL_INPUT'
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
     * Handle key down event - PREVENT HELD KEY REPEATS
     */
    handleKeyDown(keyEvent) {
        try {
            const now = Date.now();
            
            // Filter out non-typing keys (modifiers, function keys, etc.)
            const typingKeyResult = this.getTypingKey(keyEvent);
            if (!typingKeyResult || typingKeyResult === null || typingKeyResult === false) {
                return;
            }

            // SIMPLE COOLDOWN: Just prevent rapid repeated presses of the same key
            const lastTrigger = this.keyRepeatCooldown.get(typingKeyResult) || 0;
            if (now - lastTrigger < 100) { // 100ms cooldown per key (shorter)
                console.log(`🚫 Key "${typingKeyResult}" blocked - too rapid (${now - lastTrigger}ms)`);
                return;
            }
            this.keyRepeatCooldown.set(typingKeyResult, now);

            console.log(`✅ Key "${typingKeyResult}" accepted`);
            
            // Process the key press
            this.handleKeyPress(keyEvent, now);

        } catch (error) {
            console.error('Error handling key down:', error);
        }
    }

    /**
     * Handle key up event - CLEAR COOLDOWN FASTER
     */
    handleKeyUp(keyEvent) {
        try {
            // Filter out non-typing keys (modifiers, function keys, etc.)
            const typingKeyResult = this.getTypingKey(keyEvent);
            if (!typingKeyResult || typingKeyResult === null || typingKeyResult === false) {
                return;
            }

            // Clear cooldown when key is released to allow immediate re-press
            this.keyRepeatCooldown.delete(typingKeyResult);
            console.log(`🔓 Key "${typingKeyResult}" released - cooldown cleared`);

        } catch (error) {
            console.error('Error handling key up:', error);
        }
    }

    /**
     * Handle individual key press - IMMEDIATE RESPONSE LIKE PYTHON APP
     */
    handleKeyPress(keyEvent, timestamp = null) {
        try {
            const now = timestamp || Date.now();
            
            // Filter out non-typing keys (modifiers, function keys, etc.)
            const typingKeyResult = this.getTypingKey(keyEvent);
            if (!typingKeyResult) {
                return;
            }

            // Record keystroke with the actual key name
            this.keystrokes.push({
                timestamp: now,
                key: typingKeyResult
            });

            // Update session data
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
     * Get the typing key name if it's a valid typing key, otherwise return null
     */
    getTypingKey(keyEvent) {
        // Handle case where keyEvent might be an object without a name property
        if (!keyEvent || typeof keyEvent !== 'object') {

            return false;
        }
        
        const nameObj = keyEvent.name;
        
        // Handle different name formats
        let key = null;
        
        if (typeof nameObj === 'string') {
            // Old format - simple string
            key = nameObj;
        } else if (typeof nameObj === 'object' && nameObj !== null) {
            // New format - object with key states
            // Find the key that is currently pressed (true value)
            const pressedKeys = Object.entries(nameObj)
                .filter(([keyName, isPressed]) => isPressed === true)
                .map(([keyName]) => keyName);
            
            if (pressedKeys.length === 1) {
                key = pressedKeys[0];
            } else if (pressedKeys.length > 1) {
                // Multiple keys pressed - could be valid (like Shift+A)
                // For typing detection, we'll focus on the non-modifier key
                const nonModifierKeys = pressedKeys.filter(k => !this.isModifierKey(k));
                if (nonModifierKeys.length === 1) {
                    key = nonModifierKeys[0];
                } else {
                    // Multiple non-modifier keys or complex combination - skip
                    return false;
                }
            } else {
                // No keys pressed (all false) - likely a release event
                return false;
            }
        } else {

            return false;
        }
        
        // If no valid key found
        if (!key || typeof key !== 'string') {
            return false;
        }
        
        const isTyping = this.isValidTypingKey(key);
        
        if (!isTyping) {
            return null;
        } else {
            return key;
        }
    }

    /**
     * Check if key is a typing key (not modifier, function, or mouse key)
     */
    isTypingKey(keyEvent) {
        return this.getTypingKey(keyEvent) !== null;
    }

    /**
     * Helper method to check if a key is a modifier key
     */
    isModifierKey(key) {
        const modifierKeys = [
            'LEFT CTRL', 'RIGHT CTRL', 'LEFT ALT', 'RIGHT ALT',
            'LEFT SHIFT', 'RIGHT SHIFT', 'LEFT META', 'RIGHT META',
            'CTRL', 'ALT', 'SHIFT', 'META', 'CMD', 'COMMAND'
        ];
        return modifierKeys.includes(key);
    }

    /**
     * Check if a key is a valid typing key
     */
    isValidTypingKey(key) {
        // Exclude modifier keys
        const modifierKeys = [
            'LEFT CTRL', 'RIGHT CTRL', 'LEFT ALT', 'RIGHT ALT',
            'LEFT SHIFT', 'RIGHT SHIFT', 'LEFT META', 'RIGHT META',
            'CAPS LOCK', 'TAB', 'ESC', 'INSERT', 'DELETE',
            'HOME', 'END', 'PAGE UP', 'PAGE DOWN',
            'CTRL', 'ALT', 'SHIFT', 'META', 'CMD', 'COMMAND'
        ];

        // Exclude function keys
        const functionKeys = [
            'F1', 'F2', 'F3', 'F4', 'F5', 'F6',
            'F7', 'F8', 'F9', 'F10', 'F11', 'F12'
        ];

        // Exclude arrow keys
        const arrowKeys = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
        
        // EXCLUDE MOUSE CLICKS - Enhanced detection
        const mouseKeys = [
            'MOUSE LEFT', 'MOUSE RIGHT', 'MOUSE MIDDLE',
            'MOUSE 4', 'MOUSE 5', 'MOUSE WHEEL UP', 'MOUSE WHEEL DOWN',
            'LEFT MOUSE', 'RIGHT MOUSE', 'MIDDLE MOUSE',
            'MOUSE_LEFT', 'MOUSE_RIGHT', 'MOUSE_MIDDLE',
            'LEFT BUTTON', 'RIGHT BUTTON', 'MIDDLE BUTTON',
            'BUTTON 1', 'BUTTON 2', 'BUTTON 3', 'BUTTON 4', 'BUTTON 5'
        ];

        // Check if key should be excluded
        const isModifier = modifierKeys.includes(key);
        const isFunction = functionKeys.includes(key);
        const isArrow = arrowKeys.includes(key);
        const isMouse = mouseKeys.includes(key) || 
                       (key.includes('MOUSE') || key.includes('BUTTON') || 
                        key.includes('CLICK') || key.includes('SCROLL'));

        // Additional safety check for numeric keys that might be mouse buttons
        if (/^[0-9]+$/.test(key)) {
            return false;
        }

        return !isModifier && !isFunction && !isArrow && !isMouse;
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
                totalKeystrokes: this.currentSession.totalKeystrokes,
                sessionDuration: this.currentSession.startTime ? 
                    Math.round((now - this.currentSession.startTime) / 1000) : 0,
                lastKeystroke: this.currentSession.lastKeystrokeTime,
                isActive: this.typingActive || wpm > 0 // Treat non-zero WPM as active
            };
            
            // WPM troubleshooting can be enabled if needed
            // if (this.typingActive || wpm > 0) {
            //     console.log(`WPM: ${wmp}, Active: ${this.typingActive}, Keystrokes: ${this.keystrokes.length}`);
            // }
            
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
        
        // Clear key cooldown tracking
        this.keyRepeatCooldown.clear();
        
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