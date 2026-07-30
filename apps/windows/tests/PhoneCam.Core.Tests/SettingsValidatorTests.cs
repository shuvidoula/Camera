using PhoneCam.Core.Models;
using PhoneCam.Core.Services;

namespace PhoneCam.Core.Tests;

public sealed class SettingsValidatorTests
{
    [Fact]
    public void Validate_DefaultPlaceholdersAreSyntacticallyValid()
    {
        var errors = SettingsValidator.Validate(new AppSettings());

        Assert.Empty(errors);
    }

    [Fact]
    public void Validate_ReportsObsAndVideoErrors()
    {
        var settings = new AppSettings
        {
            ObsHost = " ",
            ObsPort = 70_000,
            Width = 1,
            Height = 1,
            FrameRate = 0
        };

        var errors = SettingsValidator.Validate(settings);

        Assert.Contains(errors, error => error.Contains("OBS host", StringComparison.Ordinal));
        Assert.Contains(errors, error => error.Contains("OBS port", StringComparison.Ordinal));
        Assert.Contains(errors, error => error.Contains("Размер", StringComparison.Ordinal));
        Assert.Contains(errors, error => error.Contains("Частота", StringComparison.Ordinal));
    }
}
