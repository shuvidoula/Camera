namespace PhoneCam.Desktop.Services;

public interface IObsProcessService
{
    Task<ObsProcessResult> EnsureRunningAsync(CancellationToken cancellationToken = default);
}

public sealed record ObsProcessResult(bool Started, string ExecutablePath);
