const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// The part of sensors.ps1 that takes away the driver left by versions before 1.40.0, run in the PowerShell Windows
// brings, with the system replaced: pretend registry, file and "sc.exe". What it would do is written down, not done.
const script = fs.readFileSync(path.join(__dirname, '../src/sensors.ps1'), 'utf8').replace(/\r\n/g, '\n');
const start = script.indexOf('$oldDriverService = ');
const end = script.indexOf('\nRemove-OldDriver\n');
const part = script.slice(start, end);

function run({ imagePath = null, fileIs = null, stopWorks = true, fileLocked = false }) {
    const fake = `
$ErrorActionPreference = 'Stop'
$env:WINDIR = 'C:\\Windows'
$state = @{ service = ${imagePath === null ? '$null' : `'${imagePath}'`}; file = ${fileIs === null ? '$null' : `'${fileIs}'`}; did = New-Object Collections.Generic.List[string] }
function Test-Path($p) { if ($p -like 'HKLM:*') { return $null -ne $state.service } return $null -ne $state.file }
function Get-ItemProperty($p) { return @{ ImagePath = $state.service } }
function Get-Item($p) { return @{ VersionInfo = @{ OriginalFilename = $state.file } } }
function Start-Process { $action = $args[2][0]; $state.did.Add("sc $action $($args[2][1])"); if ($action -eq 'delete' -and ${stopWorks ? '$true' : '$false'}) { $state.service = $null } }
function Remove-Item($p) { if (${fileLocked ? '$true' : '$false'}) { throw 'the file is in use' }; $state.did.Add("remove $p"); $state.file = $null }
${part}
Remove-OldDriver
[Console]::Out.WriteLine(($state.did -join '|'))
`;
    const file = path.join(os.tmpdir(), `old-driver-test-${process.pid}-${Math.random().toString(36).slice(2)}.ps1`);
    fs.writeFileSync(file, '\ufeff' + fake);
    try {
        const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        return out.trim().split('|').filter(Boolean);
    } finally { fs.unlinkSync(file); }
}

const OURS = '\\??\\C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.sys';
const FILE = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.sys';
const windows = { skip: process.platform !== 'win32' };

test('the script has the part that takes the old driver away, and runs it before the sensors', windows, () => {
    assert.ok(start > 0 && end > start);
    assert.ok(end < script.indexOf('New-Object LibreHardwareMonitor.Hardware.Computer'));
});

test('the old driver left by earlier versions is unloaded and its file taken away', windows, () => {
    assert.deepEqual(run({ imagePath: OURS, fileIs: 'WinRing0.sys' }), ['sc stop R0powershell', 'sc delete R0powershell', `remove ${FILE}`]);
});

test('on a computer without that leftover nothing at all is done', windows, () => {
    assert.deepEqual(run({}), []);
});

test('only the pieces that are left are removed', windows, () => {
    assert.deepEqual(run({ fileIs: 'WinRing0.sys' }), [`remove ${FILE}`], 'the file alone');
    assert.deepEqual(run({ imagePath: OURS }), ['sc stop R0powershell', 'sc delete R0powershell'], 'the service alone');
});

test('a service or a file that is not that driver is left alone', windows, () => {
    assert.deepEqual(run({ imagePath: OURS, fileIs: 'SomethingElse.sys' }), [], 'another file under that name');
    assert.deepEqual(run({ imagePath: '\\??\\C:\\Other\\driver.sys', fileIs: 'WinRing0.sys' }), [], 'a service of that name that runs another file');
    assert.deepEqual(run({ fileIs: 'SomethingElse.sys' }), []);
});

test('a file that cannot be removed yet does not stop the sensors', windows, () => {
    assert.deepEqual(run({ imagePath: OURS, fileIs: 'WinRing0.sys', fileLocked: true }), ['sc stop R0powershell', 'sc delete R0powershell']);
});
