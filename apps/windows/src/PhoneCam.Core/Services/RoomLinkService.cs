using System.Security.Cryptography;
using PhoneCam.Core.Models;

namespace PhoneCam.Core.Services;

public sealed class RoomLinkService
{
    public ConnectionProfile Create(AppSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);

        var room = CreateToken(9);
        var secret = CreateToken(24);
        return Build(settings, room, secret);
    }

    public ConnectionProfile Build(AppSettings settings, string room, string secret)
    {
        ArgumentNullException.ThrowIfNull(settings);
        ValidateToken(room, nameof(room));
        ValidateToken(secret, nameof(secret));

        var pwaBase = NormalizePwaBase(settings.PublicPwaUrl);
        var signal = NormalizeSignalingUrl(settings.SignalingUrl);
        var fragment =
            $"room={Uri.EscapeDataString(room)}&secret={Uri.EscapeDataString(secret)}&signal={Uri.EscapeDataString(signal)}";

        return new ConnectionProfile(
            room,
            secret,
            $"{room}.{secret}",
            $"{pwaBase}/send/#{fragment}",
            $"{pwaBase}/receive/#{fragment}");
    }

    public static string NormalizePwaBase(string value)
    {
        if (!Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            throw new ArgumentException(
                "Public PWA URL должен быть абсолютным HTTP/HTTPS адресом.",
                nameof(value));
        }

        if (!string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment))
        {
            throw new ArgumentException(
                "Public PWA URL не должен содержать query или fragment.",
                nameof(value));
        }

        return uri.AbsoluteUri.TrimEnd('/');
    }

    public static string NormalizeSignalingUrl(string value)
    {
        if (!Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) ||
            (uri.Scheme != "ws" && uri.Scheme != "wss"))
        {
            throw new ArgumentException(
                "Signaling URL должен быть абсолютным WS/WSS адресом.",
                nameof(value));
        }

        if (!string.IsNullOrEmpty(uri.Fragment))
        {
            throw new ArgumentException(
                "Signaling URL не должен содержать fragment.",
                nameof(value));
        }

        return uri.AbsoluteUri.TrimEnd('/');
    }

    private static string CreateToken(int byteCount)
    {
        var bytes = RandomNumberGenerator.GetBytes(byteCount);
        return Convert.ToBase64String(bytes)
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');
    }

    private static void ValidateToken(string value, string parameterName)
    {
        if (string.IsNullOrWhiteSpace(value) ||
            value.Any(character =>
                !char.IsAsciiLetterOrDigit(character) && character is not '-' and not '_'))
        {
            throw new ArgumentException(
                "Room и secret должны быть непустыми URL-safe токенами.",
                parameterName);
        }
    }
}
