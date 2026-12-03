using System.Diagnostics;
using System.Runtime.InteropServices;
using LibreHardwareMonitor.Hardware;

namespace MiraBox.App;

internal sealed record HardwareSample(double? cpuLoad, double? cpuTemp, double? gpuLoad, double? gpuTemp, double? memoryLoad);

internal sealed class StudioHardwareTelemetry : IDisposable
{
    readonly object gate = new();
    static readonly HardwareSample Empty = new(null, null, null, null, null);
    Task<HardwareSample>? sample;
    long sampledAt;
    Computer? computer;
    bool sensorsInitialized, disposed;
    (ulong Idle, ulong Total)? previousCpu;

    public Task<HardwareSample> Read()
    {
        lock (gate)
        {
            if (disposed) return Task.FromResult(Empty);
            if (sample is null || (sample.IsCompleted && Stopwatch.GetElapsedTime(sampledAt).TotalSeconds >= 1))
            {
                sampledAt = Stopwatch.GetTimestamp();
                sample = Task.Run(Sample);
            }
            return sample;
        }
    }

    HardwareSample Sample()
    {
        var cpu = ReadCpu();
        var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
        double? ram = GlobalMemoryStatusEx(ref memory) ? memory.Load : null;
        double? cpuTemperature = null, gpuLoad = null, gpuTemperature = null;

        if (!sensorsInitialized)
        {
            sensorsInitialized = true;
            try
            {
                computer = new Computer { IsCpuEnabled = true, IsGpuEnabled = true };
                computer.Open();
            }
            catch (Exception ex) { Trace.TraceWarning("Hardware sensor initialization failed: {0}", ex.Message); }
        }

        if (computer is not null)
        {
            var gpus = new List<(double? Load, double? Temperature)>();
            foreach (var hardware in computer.Hardware)
            {
                try
                {
                    hardware.Update();
                    if (hardware.HardwareType == HardwareType.Cpu)
                    {
                        var temperature = CpuTemperature(hardware);
                        if (temperature is not null && (cpuTemperature is null || temperature > cpuTemperature))
                            cpuTemperature = temperature;
                    }
                    else if (hardware.HardwareType is HardwareType.GpuNvidia or HardwareType.GpuAmd or HardwareType.GpuIntel)
                    {
                        var load = SensorValue(hardware, SensorType.Load, "GPU Core", "GPU Total", "D3D 3D");
                        var temperature = SensorValue(hardware, SensorType.Temperature, "GPU Core");
                        if (load is not null || temperature is not null) gpus.Add((load, temperature));
                    }
                }
                catch (Exception ex) { Trace.TraceWarning("Hardware sensor update failed: {0}", ex.Message); }
            }
            (gpuLoad, gpuTemperature) = gpus.OrderByDescending(gpu => gpu.Load ?? -1).FirstOrDefault();
        }
        return new(cpu, cpuTemperature, gpuLoad, gpuTemperature, ram);
    }

    static double? SensorValue(IHardware hardware, SensorType type, params string[] names)
    {
        foreach (var name in names)
            foreach (var sensor in hardware.Sensors)
                if (sensor.SensorType == type && sensor.Name.Equals(name, StringComparison.OrdinalIgnoreCase) &&
                    sensor.Value is float value && float.IsFinite(value))
                    return type == SensorType.Load ? Math.Clamp(value, 0, 100) : value;
        return null;
    }

    static double? CpuTemperature(IHardware hardware)
    {
        var package = SensorValue(hardware, SensorType.Temperature, "CPU Package", "Core (Tdie)", "Core (Tctl/Tdie)", "Core (Tctl)", "CPU Core");
        if (package is not null) return package;
        return hardware.Sensors.Where(sensor => sensor.SensorType == SensorType.Temperature &&
            (sensor.Name.StartsWith("CPU Core #", StringComparison.OrdinalIgnoreCase) ||
             sensor.Name.StartsWith("Core #", StringComparison.OrdinalIgnoreCase) ||
             sensor.Name.StartsWith("CCD", StringComparison.OrdinalIgnoreCase)) &&
             !sensor.Name.Contains("Distance", StringComparison.OrdinalIgnoreCase) &&
             sensor.Value is float value && float.IsFinite(value))
            .Select(sensor => (double?)sensor.Value).DefaultIfEmpty(null).Max();
    }

    double? ReadCpu()
    {
        if (!GetSystemTimes(out var idle, out var kernel, out var user)) return null;
        var total = kernel + user;
        var prior = previousCpu;
        previousCpu = (idle, total);
        if (prior is not { } previous || total <= previous.Total || idle < previous.Idle) return null;
        return Math.Clamp(100d * (1 - (double)(idle - previous.Idle) / (total - previous.Total)), 0, 100);
    }

    public void Dispose()
    {
        lock (gate)
        {
            if (disposed) return;
            disposed = true;
            if (sample is not null)
                _ = sample.ContinueWith(_ => computer?.Close(), TaskScheduler.Default);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    struct MemoryStatus
    {
        public uint Length, Load;
        public ulong TotalPhysical, AvailablePhysical, TotalPageFile, AvailablePageFile, TotalVirtual, AvailableVirtual, AvailableExtendedVirtual;
    }

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    static extern bool GetSystemTimes(out ulong idle, out ulong kernel, out ulong user);
}
