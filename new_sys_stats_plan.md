# New System Stats Plan
## Comprehensive ESP32 System Monitoring Enhancement

---

## 📋 Current System Analysis

### Existing Implementation
- **System Monitor**: Uses `systeminformation` library for CPU and Memory only
- **Update Frequency**: 2-second collection, 1-second transmission to ESP32
- **Protocol**: `STATS:CPU:X,RAM:Y,WPM:Z` format via serial
- **ESP32 Display**: Fixed 3 labels (CPU, RAM, WPM) at top-left position
- **Data Flow**: EventEmitter → main.js → serial.js → ESP32

### Current Limitations
- ❌ Only CPU and Memory monitoring
- ❌ No GPU, temperature, or storage stats
- ❌ Fixed display layout with no user customization
- ❌ Hard-coded 3-stat limitation
- ❌ No auto-alignment for different stat combinations
- ❌ Limited platform-specific hardware monitoring

---

## 🎯 New System Objectives

### Enhanced Monitoring Capabilities
- ✅ **CPU**: Usage %, Temperature, Frequency, Per-core stats
- ✅ **Memory**: Usage %, Available GB, Swap usage
- ✅ **GPU**: Usage %, Memory %, Temperature (NVIDIA/AMD)
- ✅ **Storage**: Disk usage %, I/O speeds, Temperature
- ✅ **Network**: Upload/Download speeds, Data transferred
- ✅ **System**: Overall temps, Fan speeds, Uptime
- ✅ **WPM**: Maintain existing typing stats (critical for animations)

### Dynamic Display System
- ✅ User-selectable stats (1-6 stats maximum)
- ✅ Auto-alignment algorithm for optimal layout
- ✅ Responsive text sizing based on content length
- ✅ Real-time configuration updates
- ✅ Preview system in Electron app

---

## 🏗️ New Architecture Design

### System Monitoring Stack
```
┌─────────────────────────────────────┐
│             User Settings           │
│        (Stats Selection UI)         │
└─────────────────┬───────────────────┘
                  │
┌─────────────────▼───────────────────┐
│         Enhanced System Monitor     │
│    (Multi-source Stats Collection)  │
├─────────────────────────────────────┤
│ • systeminformation (primary)       │
│ • Platform-specific GPU tools       │
│ • Temperature sensors               │
│ • Network monitoring               │
└─────────────────┬───────────────────┘
                  │
┌─────────────────▼───────────────────┐
│        Dynamic Protocol Engine      │
│     (Flexible Stats Transmission)   │
└─────────────────┬───────────────────┘
                  │
┌─────────────────▼───────────────────┐
│         ESP32 Display Manager       │
│      (Auto-layout & Rendering)      │
└─────────────────────────────────────┘
```

### Communication Protocol v2.0
```
STATS_CONFIG:cpu,gpu_temp,ram,network_down    # Configure display
STATS_DATA:45,72,67,125.5                     # Send values
WPM:23                                         # Keep separate for animations
```

### ESP32 Display Layout Algorithm
```
1 Stat:  ┌─────────────┐     2 Stats: ┌──────┬──────┐
         │             │              │      │      │
         │   CPU: 45%  │              │CPU   │ RAM  │
         │             │              │45%   │ 67%  │
         └─────────────┘              └──────┴──────┘

3 Stats: ┌─────────────┐     4 Stats: ┌──────┬──────┐
         │   CPU: 45%  │              │ CPU  │ RAM  │
         ├──────┬──────┤              │ 45%  │ 67%  │
         │ RAM  │ GPU  │              ├──────┼──────┤
         │ 67%  │ 72°C │              │ GPU  │ NET  │
         └──────┴──────┘              │ 72°C │125MB │
                                      └──────┴──────┘

5-6 Stats: Compact grid with smaller fonts
```

---

## 🔧 Implementation Phases

### Phase 1: System Cleanup & Foundation (Week 1)
**Objective**: Remove old implementation, establish new foundation

#### Tasks:
1. **Backup Current System**
   - Create git branch `feature/enhanced-stats`
   - Document current behavior for reference

2. **Clean ESP32 Code**
   - Remove fixed `cpu_label`, `ram_label` from `bongo_cat_V2.ino`
   - Remove `updateSystemStats(int cpu, int ram, int wpm)` function
   - Keep WPM functionality intact for typing animations [[memory:4555503]]
   - Add placeholder for new dynamic stats display

3. **Update Serial Protocol**
   - Modify `serial.js` to support new protocol format
   - Add backward compatibility for WPM commands
   - Implement protocol versioning

4. **Maintain Data Flow**
   - Ensure ESP32 receives keepalive data during transition
   - Implement fallback mode if new stats fail

**Deliverables**:
- [ ] Clean ESP32 codebase with old stats removed
- [ ] Enhanced serial protocol foundation
- [ ] Regression tests passing
- [ ] WPM animations still working

### Phase 2: Enhanced System Monitoring (Week 2)
**Objective**: Implement comprehensive system monitoring

#### Cross-Platform Strategy (Updated):
1. **Primary Monitoring** - `systeminformation` (confirmed best cross-platform option)
   ```javascript
   // Reliable cross-platform capabilities
   const coreStats = await Promise.all([
     si.currentLoad(),        // ✅ CPU usage (works everywhere)
     si.mem(),                // ✅ Memory stats (works everywhere)
     si.graphics(),           // ✅ GPU basic info (works everywhere)
     si.fsSize(),             // ✅ Storage usage (works everywhere)
     si.disksIO(),            // ✅ Disk I/O (works everywhere)
     si.networkStats(),       // ✅ Network data (works everywhere)
   ]);
   ```

2. **Optional Platform-Specific Enhancements**
   - **macOS**: `si.cpuTemperature()` (better support)
   - **Windows**: Custom WMI queries (fallback only)
   - **Linux**: `si.cpuTemperature()` + `si.sensors()` (best support)
   - **All Platforms**: Graceful degradation when metrics unavailable

3. **Performance-First Approach**
   ```javascript
   // Core stats: <50ms target
   // Optional stats: Async/cached to avoid blocking
   // No additional dependencies needed
   ```

#### Stats Collection Framework:
```javascript
class EnhancedSystemMonitor {
  async collectAllStats() {
    return {
      cpu: await this.getCPUStats(),
      memory: await this.getMemoryStats(), 
      gpu: await this.getGPUStats(),
      storage: await this.getStorageStats(),
      network: await this.getNetworkStats(),
      system: await this.getSystemStats()
    };
  }
}
```

**Updated Deliverables**:
- [ ] Enhanced system monitoring with 6+ reliable stat types
- [ ] Cross-platform core metrics (CPU, Memory, Storage, Network, GPU basic)
- [ ] Optional temperature monitoring with graceful fallbacks
- [ ] Performance-optimized collection (< 50ms for core stats)
- [ ] macOS/Windows/Linux compatibility tested

### Phase 3: Dynamic ESP32 Display System (Week 3)
**Objective**: Implement flexible, auto-aligning display system

#### ESP32 Display Manager:
```cpp
class DynamicStatsDisplay {
private:
  struct StatInfo {
    String label;
    String value;
    String unit;
  };
  
  std::vector<StatInfo> activeStats;
  
public:
  void configureStats(String configString);
  void updateStats(String dataString);
  void refreshDisplay();
  
private:
  void calculateLayout(int statCount);
  void renderStats();
};
```

#### Layout Algorithm Implementation:
```cpp
void calculateLayout(int statCount) {
  switch(statCount) {
    case 1: 
      setupSingleStatLayout();
      break;
    case 2: 
      setupDualStatLayout();
      break;
    case 3:
      setupTriangleLayout();
      break;
    case 4:
      setupQuadLayout();
      break;
    default:
      setupGridLayout(statCount);
  }
}
```

#### Text Sizing & Positioning:
- Auto-scale fonts based on content length
- Dynamic positioning for optimal readability
- Color coding for different stat types
- Smooth transitions between configurations

**Deliverables**:
- [ ] Dynamic ESP32 display system
- [ ] Auto-layout algorithm for 1-6 stats
- [ ] Smooth configuration updates
- [ ] Optimized rendering performance
- [ ] Visual stat type indicators

### Phase 4: User Interface & Configuration (Week 4)
**Objective**: Create intuitive stats selection and preview system

#### Electron App Settings Panel:
```html
<div class="stats-configuration">
  <h3>System Stats Display</h3>
  
  <div class="stats-selector">
    <label><input type="checkbox" data-stat="cpu"> CPU Usage</label>
    <label><input type="checkbox" data-stat="cpu_temp"> CPU Temperature</label>
    <label><input type="checkbox" data-stat="gpu"> GPU Usage</label>
    <label><input type="checkbox" data-stat="gpu_temp"> GPU Temperature</label>
    <label><input type="checkbox" data-stat="ram"> Memory Usage</label>
    <label><input type="checkbox" data-stat="storage"> Storage Usage</label>
    <label><input type="checkbox" data-stat="network"> Network Speed</label>
  </div>
  
  <div class="stats-preview">
    <!-- Real-time preview of ESP32 layout -->
  </div>
</div>
```

#### Settings Management:
- User preferences saved to settings manager
- Real-time preview updates
- Maximum 6 stats enforcement
- Stat priority ordering
- Export/import configurations

**Deliverables**:
- [ ] Intuitive stats selection UI
- [ ] Real-time ESP32 layout preview
- [ ] Settings persistence
- [ ] Configuration validation
- [ ] User documentation

### Phase 5: Testing & Optimization (Week 5)
**Objective**: Comprehensive testing and performance optimization

#### Testing Strategy:
1. **Unit Tests**
   - Individual stat collection functions
   - Protocol parsing and generation
   - Layout calculation algorithms

2. **Integration Tests**
   - End-to-end data flow
   - ESP32 display updates
   - Configuration changes

3. **Performance Tests**
   - Monitoring overhead measurement
   - Memory usage validation
   - ESP32 responsiveness testing

4. **Platform Tests**
   - Windows 10/11 compatibility
   - macOS support validation  
   - Linux distribution testing

#### Optimization Areas:
- Stat collection batching
- Caching frequently accessed data
- Protocol compression for large datasets
- ESP32 memory usage optimization

**Deliverables**:
- [ ] Comprehensive test suite
- [ ] Performance benchmarks
- [ ] Cross-platform validation
- [ ] Memory usage optimization
- [ ] Documentation and user guide

---

## 🛠️ Technical Specifications

### Monitoring Tools & Libraries

#### Primary Monitoring Stack:
```javascript
// Core system monitoring
const si = require('systeminformation');

// Enhanced GPU monitoring
const gpuInfo = require('gpu-info');
const cpuTemp = require('cpu-temperature');

// Network monitoring  
const speedTest = require('network-speed');

// Platform-specific enhancements
const { exec } = require('child_process');
```

#### Supported Statistics:

| Category | Metric | Unit | Update Rate | Platform Support |
|----------|--------|------|-------------|------------------|
| **CPU** | Usage % | % | 1s | All |
| **CPU** | Temperature | °C | 2s | All* |
| **CPU** | Frequency | GHz | 2s | All |
| **Memory** | Usage % | % | 1s | All |
| **Memory** | Available | GB | 1s | All |
| **GPU** | Usage % | % | 2s | All* |
| **GPU** | Memory % | % | 2s | All* |
| **GPU** | Temperature | °C | 2s | All* |
| **Storage** | Usage % | % | 5s | All |
| **Storage** | I/O Speed | MB/s | 2s | All |
| **Network** | Download | MB/s | 1s | All |
| **Network** | Upload | MB/s | 1s | All |

*Platform-specific implementation required

### Communication Protocol v2.0

#### Configuration Commands:
```
STATS_CONFIG:cpu,gpu_temp,ram           # Configure 3 stats
STATS_CONFIG:cpu,gpu,ram,network        # Configure 4 stats  
STATS_CONFIG:clear                      # Clear all stats
```

#### Data Commands:
```
STATS_DATA:45,72,67                     # CPU 45%, GPU 72°C, RAM 67%
STATS_DATA:45,85,67,125.5               # + Network 125.5 MB/s
```

#### Legacy Support:
```
WPM:23                                  # Keep for typing animations
TIME:14:30                              # Keep for time display
```

#### Error Handling:
```
STATS_ERROR:INVALID_CONFIG              # Configuration error
STATS_ERROR:COLLECTION_FAILED           # Monitoring error
STATS_ERROR:GPU_UNAVAILABLE             # Hardware limitation
```

### ESP32 Display Specifications

#### Screen Layout Grid:
```
320x240 pixel display divided into flexible grid:

Single Stat (320x240):
┌─────────────────────────────────────┐
│                                     │
│              CPU: 45%               │ Large font (32px)
│                                     │
└─────────────────────────────────────┘

Dual Stats (160x240 each):
┌─────────────────┬─────────────────┐
│     CPU: 45%    │    RAM: 67%     │ Medium font (24px)
│                 │                 │
└─────────────────┴─────────────────┘

Quad Stats (160x120 each):
┌─────────────────┬─────────────────┐
│   CPU: 45%      │   RAM: 67%      │ Small font (16px)
├─────────────────┼─────────────────┤
│   GPU: 72°C     │   NET: 125MB    │
└─────────────────┴─────────────────┘
```

#### Font Scaling:
- **1-2 stats**: Large font (24-32px)
- **3-4 stats**: Medium font (16-24px)  
- **5-6 stats**: Small font (12-16px)
- Auto-truncation for long values

#### Color Coding:
- **Green**: Normal range (CPU < 70%, Temp < 60°C)
- **Yellow**: Warning range (CPU 70-90%, Temp 60-80°C)
- **Red**: Critical range (CPU > 90%, Temp > 80°C)
- **Blue**: Network/Storage activity
- **White**: WPM and time (unchanged)

---

## ⚠️ Risk Mitigation

### ESP32 Connection Stability
**Risk**: ESP32 loses connection during stats system changes
**Mitigation**:
- Implement protocol versioning for backward compatibility
- Maintain WPM data stream during transitions
- Add connection heartbeat mechanism
- Graceful fallback to minimal stats mode

### Performance Impact
**Risk**: Enhanced monitoring causes system slowdown
**Mitigation**:
- Implement adaptive polling rates
- Use CPU-aware monitoring intensity
- Cache frequently accessed data
- Optimize stat collection batching

### Platform Compatibility
**Risk**: GPU/temperature monitoring fails on some systems
**Mitigation**:
- Implement graceful degradation
- Provide fallback monitoring methods
- Clear error messaging for unsupported features
- Extensive cross-platform testing

### Memory Usage on ESP32
**Risk**: Dynamic display system uses too much memory
**Mitigation**:
- Optimize string handling and storage
- Implement stat data compression
- Monitor heap usage continuously
- Design for ESP32 memory constraints

---

## 🧪 Testing Strategy

### Development Testing
1. **Unit Tests** (Jest)
   ```javascript
   describe('Enhanced System Monitor', () => {
     test('should collect all available stats', async () => {
       const stats = await monitor.collectAllStats();
       expect(stats).toHaveProperty('cpu');
       expect(stats).toHaveProperty('gpu');
       expect(stats.cpu.usage).toBeGreaterThan(0);
     });
   });
   ```

2. **ESP32 Integration Tests**
   - Protocol compliance testing
   - Display layout validation
   - Memory usage monitoring
   - Response time measurement

3. **Cross-Platform Tests**
   - Windows 10/11 (Intel/AMD/NVIDIA)
   - macOS (Intel/Apple Silicon)
   - Linux (Ubuntu/Fedora)

### User Acceptance Testing
1. **Stats Selection Interface**
   - Intuitive stat selection process
   - Real-time preview accuracy
   - Configuration persistence

2. **Display Quality**
   - Readability across stat combinations
   - Layout attractiveness
   - Performance responsiveness

3. **System Performance**
   - Minimal impact on system resources
   - Stable ESP32 connection
   - Accurate stat reporting

---

## 📚 Documentation Plan

### Technical Documentation
- [ ] API reference for new monitoring functions
- [ ] Protocol specification v2.0
- [ ] ESP32 display algorithm documentation
- [ ] Platform-specific setup guides

### User Documentation  
- [ ] Stats selection guide
- [ ] Troubleshooting common issues
- [ ] Performance optimization tips
- [ ] Hardware compatibility matrix

### Developer Documentation
- [ ] Architecture overview
- [ ] Contributing guidelines
- [ ] Testing procedures
- [ ] Release process

---

## 🎯 Success Metrics

### Functionality Goals
- ✅ Support 6+ different stat types
- ✅ Auto-layout for 1-6 stat combinations
- ✅ < 100ms stat collection overhead
- ✅ 90%+ cross-platform compatibility
- ✅ Zero regression in WPM functionality [[memory:4555503]]

### Performance Goals
- ✅ < 5% CPU overhead for monitoring
- ✅ < 50MB memory usage increase
- ✅ 1-second maximum stat update latency
- ✅ Stable ESP32 connection (99%+ uptime)

### User Experience Goals
- ✅ Intuitive stat selection (< 30s to configure)
- ✅ Attractive display layouts
- ✅ Clear documentation and setup
- ✅ Responsive technical support

---

## 🚀 Next Steps

1. **Create feature branch**: `git checkout -b feature/enhanced-stats`
2. **Begin Phase 1**: System cleanup and protocol foundation
3. **Set up development environment** with enhanced monitoring tools
4. **Create test framework** for regression testing
5. **Document current behavior** before making changes

---

*This plan represents a comprehensive approach to enhancing the ESP32 system stats with user-configurable, auto-aligning display capabilities while maintaining system stability and performance.*
