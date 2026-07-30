namespace PhoneCam.Core.Models;

public sealed class AppSettings
{
    public string PublicPwaUrl { get; set; } = "https://YOUR_GITHUB_USER.github.io/ShuviDoulaCamera";

    public string SignalingUrl { get; set; } = "wss://YOUR_SIGNALING_HOST/connect";

    public string ObsHost { get; set; } = "127.0.0.1";

    public int ObsPort { get; set; } = 4455;

    public string ObsPassword { get; set; } = string.Empty;

    public string SceneName { get; set; } = "ShuviDoulaCamera";

    public string SourceName { get; set; } = "ShuviDoulaCamera Receiver";

    public int Width { get; set; } = 1280;

    public int Height { get; set; } = 720;

    public int FrameRate { get; set; } = 60;

    public AppSettings Copy() =>
        new()
        {
            PublicPwaUrl = PublicPwaUrl,
            SignalingUrl = SignalingUrl,
            ObsHost = ObsHost,
            ObsPort = ObsPort,
            ObsPassword = ObsPassword,
            SceneName = SceneName,
            SourceName = SourceName,
            Width = Width,
            Height = Height,
            FrameRate = FrameRate
        };
}
