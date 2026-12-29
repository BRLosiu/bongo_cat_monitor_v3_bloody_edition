const { execFile } = require('child_process');

const TASK_NAME = 'Bongo Cat';

const quote = (value) => `'${value.replace(/'/g, "''")}'`;
const quoteArg = (value) => (/\s/.test(value) ? `"${value}"` : value);

/**
 * The app needs administrator rights, and Windows does not start such programs from the
 * usual autostart list. A scheduled task with highest privileges does, without a prompt.
 */
function buildEnableScript({ exePath, args = [] }) {
    return [
        "$ErrorActionPreference = 'Stop'",
        '$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name',
        `$action = New-ScheduledTaskAction -Execute ${quote(exePath)} -Argument ${quote(args.map(quoteArg).join(' '))}`,
        '$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user',
        '$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest',
        '$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -Priority 5',
        `Register-ScheduledTask -TaskName ${quote(TASK_NAME)} -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null`
    ].join('\n');
}

function runPowerShell(script) {
    return new Promise((resolve, reject) => {
        execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', script],
            { windowsHide: true, timeout: 30000 },
            (error, stdout, stderr) => (error ? reject(new Error(stderr.trim() || error.message)) : resolve(stdout.trim())));
    });
}

/** Whether Windows will start this very copy of the app, not one from another folder */
async function isEnabled(exePath) {
    const startedExe = await runPowerShell(
        `$task = Get-ScheduledTask -TaskName ${quote(TASK_NAME)} -ErrorAction SilentlyContinue\n` +
        "if ($task -and $task.State -ne 'Disabled') { $task.Actions[0].Execute }\nexit 0");
    return startedExe.toLowerCase() === exePath.toLowerCase();
}

const enable = (command) => runPowerShell(buildEnableScript(command));

const disable = () => runPowerShell(
    `Unregister-ScheduledTask -TaskName ${quote(TASK_NAME)} -Confirm:$false -ErrorAction Stop`);

module.exports = { TASK_NAME, buildEnableScript, isEnabled, enable, disable };
