using PhoneCam.Core.Models;

namespace PhoneCam.Core.Tests;

public sealed class AppSettingsDefaultsTests
{
    [Fact]
    public void Defaults_UseShuviDoulaCameraBranding()
    {
        var settings = new AppSettings();

        Assert.Equal(
            "https://YOUR_GITHUB_USER.github.io/ShuviDoulaCamera",
            settings.PublicPwaUrl);
        Assert.Equal("ShuviDoulaCamera", settings.SceneName);
        Assert.Equal("ShuviDoulaCamera Receiver", settings.SourceName);
    }
}
