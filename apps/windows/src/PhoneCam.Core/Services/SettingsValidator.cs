using PhoneCam.Core.Models;

namespace PhoneCam.Core.Services;

public static class SettingsValidator
{
    public static IReadOnlyList<string> Validate(AppSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        var errors = new List<string>();

        TryValidate(() => RoomLinkService.NormalizePwaBase(settings.PublicPwaUrl), errors);
        TryValidate(() => RoomLinkService.NormalizeSignalingUrl(settings.SignalingUrl), errors);

        if (string.IsNullOrWhiteSpace(settings.ObsHost))
        {
            errors.Add("Укажите OBS host.");
        }

        if (settings.ObsPort is < 1 or > 65535)
        {
            errors.Add("OBS port должен быть от 1 до 65535.");
        }

        if (string.IsNullOrWhiteSpace(settings.SceneName))
        {
            errors.Add("Имя OBS-сцены не может быть пустым.");
        }

        if (string.IsNullOrWhiteSpace(settings.SourceName))
        {
            errors.Add("Имя OBS-источника не может быть пустым.");
        }

        if (settings.Width is < 320 or > 7680 || settings.Height is < 240 or > 4320)
        {
            errors.Add("Размер browser source находится вне поддерживаемого диапазона.");
        }

        if (settings.FrameRate is < 1 or > 120)
        {
            errors.Add("Частота кадров должна быть от 1 до 120.");
        }

        return errors;
    }

    private static void TryValidate(Func<string> validation, ICollection<string> errors)
    {
        try
        {
            _ = validation();
        }
        catch (ArgumentException exception)
        {
            errors.Add(exception.Message.Split(Environment.NewLine)[0]);
        }
    }
}
