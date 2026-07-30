using QRCoder;

namespace PhoneCam.Desktop.Services;

public sealed class QrCodeService : IQrCodeService
{
    public byte[] CreatePng(string value)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value);
        using var generator = new QRCodeGenerator();
        using var qrCodeData = generator.CreateQrCode(
            value,
            QRCodeGenerator.ECCLevel.Q);
        using var qrCode = new PngByteQRCode(qrCodeData);
        return qrCode.GetGraphic(8);
    }
}
