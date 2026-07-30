namespace PhoneCam.Desktop.Services;

public interface IQrCodeService
{
    byte[] CreatePng(string value);
}
