using System.Diagnostics;
using System.Windows;

namespace PhoneCam.Desktop.Services;

public sealed class WpfDesktopActions : IDesktopActions
{
    public void CopyText(string value)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value);
        Clipboard.SetText(value);
    }

    public void OpenUrl(string url)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(url);
        Process.Start(
            new ProcessStartInfo
            {
                FileName = url,
                UseShellExecute = true
            });
    }
}
