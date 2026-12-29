const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const script = fs.readFileSync(path.join(__dirname, '../src/sensors.ps1'), 'utf8').replace(/\r\n/g, '\n');
const functionText = (name) => new RegExp(`^function ${name}\\(.*?^}`, 'ms').exec(script)[0];

// Cards as the sensor library describes them: [type, usage, temperature], null when there is no reading
const CASES = {
    both: [['GpuAmd', 3, 49], ['GpuNvidia', 80, 57]],
    'GeForce silent for a moment': [['GpuAmd', 3, 49], ['GpuNvidia', null, null]],
    'GeForce without temperature': [['GpuAmd', 3, 49], ['GpuNvidia', 80, null]],
    'only Radeon': [['GpuAmd', 3, 49]],
    'two Radeons, the first without temperature': [['GpuAmd', 3, null], ['GpuAmd', 90, 70]],
    none: []
};

test('the graphics readings always come from the dedicated card', { skip: process.platform !== 'win32' }, () => {
    const card = ([type, usage, temperature]) => {
        const sensors = [['Load', usage], ['Temperature', temperature]].filter(([, value]) => value !== null)
            .map(([kind, value]) => `[pscustomobject]@{ SensorType = '${kind}'; Name = 'GPU Core'; Value = ${value} }`);
        return `([pscustomobject]@{ HardwareType = '${type}'; Sensors = @(${sensors.join(', ')}) } | Add-Member ScriptMethod Update {} -PassThru)`;
    };
    const run = [functionText('Get-Reading'), functionText('Read-Graphics'),
        ...Object.values(CASES).map((cards) => `$r = @{ gpuUsage = $null; gpuTemperature = $null }; Read-Graphics @(${cards.map(card).join(', ')}) $r; "$($r.gpuUsage)/$($r.gpuTemperature)"`)
    ].join('\n');
    const output = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(run, 'utf16le').toString('base64')],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    assert.deepEqual(output.trim().split(/\r?\n/), ['80/57', '/', '80/', '3/49', '90/70', '/']);
});
