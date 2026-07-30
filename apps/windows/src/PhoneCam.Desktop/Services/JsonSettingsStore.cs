using System.IO;
using System.Text.Json;
using PhoneCam.Core.Models;

namespace PhoneCam.Desktop.Services;

public sealed class JsonSettingsStore : ISettingsStore
{
    private static readonly JsonSerializerOptions SerializerOptions =
        new()
        {
            WriteIndented = true,
            PropertyNameCaseInsensitive = true
    };

    private readonly string _settingsPath;
    private readonly string _defaultsPath;
    private readonly string? _legacySettingsPath;
    private readonly string? _legacyDefaultsPath;

    public JsonSettingsStore(
        string? settingsPath = null,
        string? defaultsPath = null)
    {
        var localAppData =
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        _settingsPath = settingsPath ?? Path.Combine(
            localAppData,
            "ShuviDoulaCamera",
            "settings.json");
        _defaultsPath = defaultsPath ?? Path.Combine(
            AppContext.BaseDirectory,
            "shuvidoulacamera.defaults.json");
        _legacySettingsPath = settingsPath is null
            ? Path.Combine(localAppData, "PhoneCam Desktop", "settings.json")
            : null;
        _legacyDefaultsPath = defaultsPath is null
            ? Path.Combine(AppContext.BaseDirectory, "phonecam.defaults.json")
            : null;
    }

    public async Task<AppSettings> LoadAsync(CancellationToken cancellationToken = default)
    {
        var bundled = await TryLoadAsync(_defaultsPath, cancellationToken)
            .ConfigureAwait(false);
        if (bundled is null && _legacyDefaultsPath is not null)
        {
            bundled = await TryLoadAsync(_legacyDefaultsPath, cancellationToken)
                .ConfigureAwait(false);
        }
        bundled ??= new AppSettings();

        var local = await TryLoadAsync(_settingsPath, cancellationToken)
            .ConfigureAwait(false);
        if (local is null && _legacySettingsPath is not null)
        {
            local = await TryLoadAsync(_legacySettingsPath, cancellationToken)
                .ConfigureAwait(false);
        }

        if (local is null)
        {
            return bundled;
        }

        if (ShouldUseBundledValue(local.PublicPwaUrl, "YOUR_GITHUB_USER"))
        {
            local.PublicPwaUrl = bundled.PublicPwaUrl;
        }
        if (ShouldUseBundledValue(local.SignalingUrl, "YOUR_SIGNALING_HOST"))
        {
            local.SignalingUrl = bundled.SignalingUrl;
        }

        return local;
    }

    public async Task SaveAsync(
        AppSettings settings,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(settings);
        var directory = Path.GetDirectoryName(_settingsPath) ??
                        throw new InvalidOperationException("Некорректный путь settings.json.");
        Directory.CreateDirectory(directory);

        var temporaryPath = _settingsPath + ".tmp";
        await using (var stream = File.Create(temporaryPath))
        {
            await JsonSerializer.SerializeAsync(
                    stream,
                    settings,
                    SerializerOptions,
                    cancellationToken)
                .ConfigureAwait(false);
        }

        File.Move(temporaryPath, _settingsPath, true);
    }

    private static async Task<AppSettings?> TryLoadAsync(
        string path,
        CancellationToken cancellationToken)
    {
        if (!File.Exists(path))
        {
            return null;
        }

        try
        {
            await using var stream = File.OpenRead(path);
            return await JsonSerializer.DeserializeAsync<AppSettings>(
                    stream,
                    SerializerOptions,
                    cancellationToken)
                .ConfigureAwait(false);
        }
        catch (JsonException)
        {
            return null;
        }
        catch (IOException)
        {
            return null;
        }
    }

    private static bool ShouldUseBundledValue(string value, string marker) =>
        string.IsNullOrWhiteSpace(value) ||
        value.Contains(marker, StringComparison.OrdinalIgnoreCase);
}
