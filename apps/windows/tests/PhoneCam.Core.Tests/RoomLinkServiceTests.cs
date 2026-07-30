using System.Text.RegularExpressions;
using PhoneCam.Core.Models;
using PhoneCam.Core.Services;

namespace PhoneCam.Core.Tests;

public sealed class RoomLinkServiceTests
{
    private readonly RoomLinkService _service = new();

    [Fact]
    public void Build_UsesExpectedRoutesAndFragmentContract()
    {
        var settings = new AppSettings
        {
            PublicPwaUrl = "https://example.github.io/ShuviDoulaCamera/",
            SignalingUrl = "wss://signal.example/socket?region=eu"
        };

        var profile = _service.Build(settings, "room_1", "secret-2");

        Assert.Equal("room_1.secret-2", profile.ConnectionCode);
        Assert.Equal(
            "https://example.github.io/ShuviDoulaCamera/send/#room=room_1&secret=secret-2&signal=wss%3A%2F%2Fsignal.example%2Fsocket%3Fregion%3Deu",
            profile.SenderUrl);
        Assert.Equal(
            "https://example.github.io/ShuviDoulaCamera/receive/#room=room_1&secret=secret-2&signal=wss%3A%2F%2Fsignal.example%2Fsocket%3Fregion%3Deu",
            profile.ReceiverUrl);
    }

    [Fact]
    public void Create_ProducesUrlSafeRoomAndSecret()
    {
        var settings = ValidSettings();

        var profile = _service.Create(settings);

        Assert.Matches(new Regex("^[A-Za-z0-9_-]{12}$"), profile.Room);
        Assert.Matches(new Regex("^[A-Za-z0-9_-]{32}$"), profile.Secret);
        Assert.DoesNotContain("+", profile.ConnectionCode);
        Assert.DoesNotContain("/", profile.ConnectionCode);
        Assert.DoesNotContain("=", profile.ConnectionCode);
    }

    [Theory]
    [InlineData("not-a-url")]
    [InlineData("ftp://example.test/app")]
    [InlineData("https://example.test/app#unsafe")]
    public void NormalizePwaBase_RejectsInvalidValues(string value)
    {
        Assert.Throws<ArgumentException>(() => RoomLinkService.NormalizePwaBase(value));
    }

    [Theory]
    [InlineData("https://signal.example")]
    [InlineData("signal.example")]
    [InlineData("wss://signal.example/#unsafe")]
    public void NormalizeSignalingUrl_RejectsInvalidValues(string value)
    {
        Assert.Throws<ArgumentException>(() => RoomLinkService.NormalizeSignalingUrl(value));
    }

    private static AppSettings ValidSettings() =>
        new()
        {
            PublicPwaUrl = "https://example.test/shuvidoulacamera",
            SignalingUrl = "wss://signal.example"
        };
}
