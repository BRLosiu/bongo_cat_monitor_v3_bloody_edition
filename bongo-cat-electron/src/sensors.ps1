# Prints CPU temperature, GPU usage and GPU temperature as one JSON line every 2 seconds,
# for as long as the app that started it is running.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$app = [Diagnostics.Process]::GetProcessById([int]$env:BONGO_APP_PID)

# HWiNFO shares its readings with other programs while it is running
function Read-HwinfoCpuTemperature {
    try { $map = [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting('Global\HWiNFO_SENS_SM2', 'Read') } catch { return $null }
    try {
        $view = $map.CreateViewStream(0, 0, 'Read')
        $reader = New-Object IO.BinaryReader $view
        if ($reader.ReadUInt32() -ne 0x53695748) { return $null }
        $view.Position = 12
        if ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $reader.ReadInt64() -gt 30) { return $null }
        $view.Position = 32
        $start = $reader.ReadUInt32(); $size = $reader.ReadUInt32(); $count = $reader.ReadUInt32()
        $found = @{}
        for ($i = 0; $i -lt $count; $i++) {
            $view.Position = $start + $i * $size
            if ($reader.ReadUInt32() -ne 1) { continue } # 1 = temperature
            $view.Position += 8
            $name = [Text.Encoding]::ASCII.GetString($reader.ReadBytes(128)).Split([char]0)[0]
            if ($name -notlike 'CPU*' -or $found.ContainsKey($name)) { continue }
            $view.Position += 144
            $found[$name] = $reader.ReadDouble()
        }
        foreach ($name in 'CPU (Tctl/Tdie)', 'CPU Package', 'CPU Die (average)') {
            if ($found[$name] -gt 0) { return $found[$name] }
        }
        return $null
    } finally {
        $map.Dispose()
    }
}

function Get-Reading($hardware, $type, $names, $lowest) {
    foreach ($name in $names) {
        foreach ($sensor in $hardware.Sensors) {
            if ("$($sensor.SensorType)" -eq $type -and $sensor.Name -eq $name -and $sensor.Value -ge $lowest) { return $sensor.Value }
        }
    }
    return $null
}

# A dedicated card comes before the graphics built into the processor. When the dedicated one gives
# no reading for a moment, the value stays empty: the other card's would look like its own.
function Read-Graphics($allHardware, $result) {
    foreach ($type in 'GpuNvidia', 'GpuAmd', 'GpuIntel') {
        $cards = @($allHardware | Where-Object { "$($_.HardwareType)" -eq $type })
        if ($cards.Count -eq 0) { continue }
        foreach ($gpu in $cards) {
            $gpu.Update()
            $usage = Get-Reading $gpu 'Load' ('GPU Core', 'D3D 3D') 0
            if ($null -ne $usage) { $result.gpuUsage = $usage }
            $result.gpuTemperature = Get-Reading $gpu 'Temperature' ('GPU Core', 'GPU Hot Spot', 'GPU Package') 1
            if ($null -ne $result.gpuTemperature) { return }
        }
        return
    }
}

# Versions of the app before 1.40.0 read the processor through the WinRing0 driver, which has a known security hole
# (CVE-2020-14979). The sensor library loaded it as the service R0powershell from a file it put beside powershell.exe,
# and when an installer closed the app the driver stayed behind. Nothing uses it any more, so it is unloaded and its
# file is taken away: only this one service, only this one file, and only when they really are that driver.
$oldDriverService = 'R0powershell'
$oldDriverKey = "HKLM:\SYSTEM\CurrentControlSet\Services\$oldDriverService"
$oldDriverFile = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.sys'

function Test-OldDriver($imagePath, $originalName) {
    return "$imagePath" -like '*\WindowsPowerShell\v1.0\powershell.sys' -and "$originalName" -eq 'WinRing0.sys'
}

function Remove-OldDriver {
    try {
        $hasService = Test-Path $oldDriverKey
        $hasFile = Test-Path $oldDriverFile
        if (-not $hasService -and -not $hasFile) { return }
        # A file that is gone already cannot say what it was; the service's own path then decides
        $originalName = if ($hasFile) { (Get-Item $oldDriverFile -Force).VersionInfo.OriginalFilename } else { 'WinRing0.sys' }
        if ($originalName -ne 'WinRing0.sys') { return }
        if ($hasService) {
            if (-not (Test-OldDriver (Get-ItemProperty $oldDriverKey).ImagePath $originalName)) { return }
            foreach ($action in 'stop', 'delete') {
                $null = Start-Process 'sc.exe' -ArgumentList $action, $oldDriverService -Wait -WindowStyle Hidden -PassThru
            }
        }
        if ($hasFile) { Remove-Item $oldDriverFile -Force }
        if ((Test-Path $oldDriverKey) -or (Test-Path $oldDriverFile)) { [Console]::Error.WriteLine('The old sensor driver is still there; it will be tried again at the next start') }
        else { [Console]::Error.WriteLine('The old sensor driver was unloaded and its file taken away') }
    } catch {
        [Console]::Error.WriteLine("The old sensor driver stays for now: $_")
    }
}
Remove-OldDriver

$computer = $null
try {
    Add-Type -Path (Join-Path $env:BONGO_SENSOR_LIBRARY 'HidSharp.dll')
    Add-Type -Path (Join-Path $env:BONGO_SENSOR_LIBRARY 'LibreHardwareMonitorLib.dll')
    $computer = New-Object LibreHardwareMonitor.Hardware.Computer
    $computer.IsGpuEnabled = $true
    $computer.Open()
} catch {
    [Console]::Error.WriteLine("Sensor library not available: $_")
    $computer = $null
}

# The library reads the processor through PawnIO, a system driver the user installs separately (https://pawnio.eu).
# The WinRing0 driver that older versions of the library brought along (CVE-2020-14979) is no longer used.
function Test-ProcessorDriver {
    try { return [bool][LibreHardwareMonitor.PawnIo.PawnIo]::IsInstalled } catch { return $false }
}

# Most of what PowerShell and the sensor library load is needed only while starting.
# Asking for a tiny working set makes Windows take those pages back; the script keeps what it really uses.
function Release-Memory {
    try {
        [GC]::Collect()
        $self = [Diagnostics.Process]::GetCurrentProcess()
        $limit = $self.MaxWorkingSet
        $self.MaxWorkingSet = [IntPtr]8MB
        $self.MaxWorkingSet = $limit
        $self.Dispose()
    } catch { }
}

$round = 0
try {
    while (-not $app.HasExited) {
        $result = @{ cpuTemperature = $null; gpuUsage = $null; gpuTemperature = $null }
        try {
            $result.cpuTemperature = Read-HwinfoCpuTemperature
            if ($computer) {
                # Without HWiNFO the CPU can only be read through a system driver, so it is asked for only then
                if ($null -eq $result.cpuTemperature) {
                    if (-not $computer.IsCpuEnabled) { $computer.IsCpuEnabled = $true }
                    foreach ($cpu in $computer.Hardware | Where-Object { "$($_.HardwareType)" -eq 'Cpu' } | Select-Object -First 1) {
                        $cpu.Update()
                        $result.cpuTemperature = Get-Reading $cpu 'Temperature' ('Core (Tctl/Tdie)', 'CPU Package', 'Core (Tctl)', 'Core (Tdie)', 'Core Max', 'Core Average') 1
                    }
                }
                Read-Graphics $computer.Hardware $result
                # Said only when it is the reason for the missing reading, so that the app can tell the user what to install
                if ($null -eq $result.cpuTemperature -and -not (Test-ProcessorDriver)) { $result.processorDriverMissing = $true }
            }
        } catch {
            [Console]::Error.WriteLine("Reading sensors failed: $_")
        }
        [Console]::Out.WriteLine(($result | ConvertTo-Json -Compress))
        if ($round % 5 -eq 2) { Release-Memory } # Soon after the start, then every ten seconds: it grows by a megabyte a second otherwise
        $round++
        $null = $app.WaitForExit(2000)
    }
} finally {
    if ($computer) { $computer.Close() }
}
