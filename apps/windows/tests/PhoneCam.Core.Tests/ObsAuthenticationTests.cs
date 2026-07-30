using PhoneCam.Core.Obs;

namespace PhoneCam.Core.Tests;

public sealed class ObsAuthenticationTests
{
    [Fact]
    public void CreateResponse_ReturnsProtocolV5Digest()
    {
        var result = ObsAuthentication.CreateResponse(
            "supersecret",
            "saltvalue",
            "challengevalue");

        Assert.Equal("nxuoJvO5mg+M/CfiNUXSe5ctS6QrjhN8ExImgYEOtmk=", result);
    }
}
