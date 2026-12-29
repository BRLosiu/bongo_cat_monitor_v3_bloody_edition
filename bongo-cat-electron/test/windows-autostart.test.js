const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { TASK_NAME, buildEnableScript } = require('../src/windows-autostart');

test('quotes paths with spaces and apostrophes', () => {
    const script = buildEnableScript({ exePath: "C:\\Kot's apps\\Bongo Cat.exe", args: ['C:\\my app', '--hidden'] });
    assert.ok(script.includes("-Execute 'C:\\Kot''s apps\\Bongo Cat.exe'"));
    assert.ok(script.includes(`-Argument '"C:\\my app" --hidden'`));
});

// Builds the task in memory only; nothing is registered on this computer
test('Windows accepts the task and its settings', { skip: process.platform !== 'win32' }, () => {
    const script = buildEnableScript({ exePath: "C:\\Kot's apps\\Bongo Cat.exe", args: ['--hidden'] });
    const register = script.split('\n').find((line) => line.startsWith('Register-ScheduledTask'));
    assert.ok(register.includes(`-TaskName '${TASK_NAME}'`));
    const inspect = script.replace(register, `@{
        exe = $action.Execute; args = $action.Arguments; level = "$($principal.RunLevel)"
        limit = $settings.ExecutionTimeLimit; onlyOnMains = $settings.DisallowStartIfOnBatteries
        stopOnBattery = $settings.StopIfGoingOnBatteries; priority = $settings.Priority
        trigger = $trigger.CimClass.CimClassName; user = $trigger.UserId
    } | ConvertTo-Json`);
    const task = JSON.parse(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', inspect]).toString());
    assert.equal(task.exe, "C:\\Kot's apps\\Bongo Cat.exe");
    assert.equal(task.args, '--hidden');
    assert.equal(task.level, 'Highest');
    assert.equal(task.limit, 'PT0S');
    assert.equal(task.onlyOnMains, false);
    assert.equal(task.stopOnBattery, false);
    assert.equal(task.priority, 5);
    assert.equal(task.trigger, 'MSFT_TaskLogonTrigger');
    assert.ok(task.user);
});
