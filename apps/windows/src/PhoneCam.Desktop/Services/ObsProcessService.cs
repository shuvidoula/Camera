using System.Diagnostics;
using System.IO;

namespace PhoneCam.Desktop.Services;

public sealed class ObsProcessService : IObsProcessService
{
    public Task<ObsProcessResult> EnsureRunningAsync(
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (IsObsRunning())
        {
            return Task.FromResult(new ObsProcessResult(false, string.Empty));
        }

        var executable = FindObsExecutable();
        if (executable is null)
        {
            throw new FileNotFoundException(
                "OBS Studio не найден. Установите OBS 28 или новее либо сначала запустите его вручную.");
        }

        var process = Process.Start(
            new ProcessStartInfo
            {
                FileName = executable,
                Arguments = "--minimize-to-tray",
                WorkingDirectory = Path.GetDirectoryName(executable),
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Hidden
            });

        if (process is null)
        {
            throw new InvalidOperationException("Windows не смог запустить OBS Studio.");
        }

        process.Dispose();
        return Task.FromResult(new ObsProcessResult(true, executable));
    }

    private static bool IsObsRunning()
    {
        foreach (var processName in new[] { "obs64", "obs32" })
        {
            var processes = Process.GetProcessesByName(processName);
            try
            {
                if (processes.Length > 0)
                {
                    return true;
                }
            }
            finally
            {
                foreach (var process in processes)
                {
                    process.Dispose();
                }
            }
        }

        return false;
    }

    private static string? FindObsExecutable()
    {
        var candidates = new[]
        {
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                "obs-studio",
                "bin",
                "64bit",
                "obs64.exe"),
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                "obs-studio",
                "bin",
                "64bit",
                "obs64.exe"),
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs",
                "obs-studio",
                "bin",
                "64bit",
                "obs64.exe")
        };

        return candidates.FirstOrDefault(File.Exists);
    }
}
