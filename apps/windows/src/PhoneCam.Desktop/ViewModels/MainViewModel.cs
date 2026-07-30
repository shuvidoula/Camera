using System.IO;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PhoneCam.Core.Models;
using PhoneCam.Core.Obs;
using PhoneCam.Core.Services;
using PhoneCam.Desktop.Services;

namespace PhoneCam.Desktop.ViewModels;

public sealed class MainViewModel : ViewModelBase, IAsyncDisposable
{
    private readonly ISettingsStore _settingsStore;
    private readonly RoomLinkService _roomLinkService;
    private readonly IQrCodeService _qrCodeService;
    private readonly IObsProcessService _obsProcessService;
    private readonly IDesktopActions _desktopActions;
    private readonly Func<IObsWebSocketClient> _obsClientFactory;
    private readonly ObsSceneService _obsSceneService;
    private readonly CancellationTokenSource _lifetime = new();
    private IObsWebSocketClient? _obsClient;
    private string? _obsConnectionKey;
    private AppSettings _settings = new();
    private ConnectionProfile? _profile;
    private string _status = "Загрузка настроек…";
    private string _statusColor = "#8190FF";
    private string _connectionCode = string.Empty;
    private string _senderUrl = string.Empty;
    private string _receiverUrl = string.Empty;
    private ImageSource? _senderQrImage;
    private bool _isBusy;
    private bool _cameraRunning;

    public MainViewModel(
        ISettingsStore settingsStore,
        RoomLinkService roomLinkService,
        IQrCodeService qrCodeService,
        IObsProcessService obsProcessService,
        IDesktopActions desktopActions,
        Func<IObsWebSocketClient> obsClientFactory,
        ObsSceneService obsSceneService)
    {
        _settingsStore = settingsStore;
        _roomLinkService = roomLinkService;
        _qrCodeService = qrCodeService;
        _obsProcessService = obsProcessService;
        _desktopActions = desktopActions;
        _obsClientFactory = obsClientFactory;
        _obsSceneService = obsSceneService;

        GenerateCommand = new RelayCommand(GenerateProfile, () => !IsBusy);
        CopyConnectionCodeCommand = new RelayCommand(
            () => Copy(ConnectionCode, "Код подключения скопирован."),
            () => !string.IsNullOrWhiteSpace(ConnectionCode));
        CopySenderUrlCommand = new RelayCommand(
            () => Copy(SenderUrl, "Sender-ссылка скопирована."),
            () => !string.IsNullOrWhiteSpace(SenderUrl));
        CopyReceiverUrlCommand = new RelayCommand(
            () => Copy(ReceiverUrl, "Receiver-ссылка скопирована."),
            () => !string.IsNullOrWhiteSpace(ReceiverUrl));
        OpenSenderUrlCommand = new RelayCommand(
            OpenSenderUrl,
            () => !string.IsNullOrWhiteSpace(SenderUrl));
        SaveSettingsCommand = new AsyncRelayCommand(SaveSettingsAsync, () => !IsBusy);
        ConnectObsCommand = new AsyncRelayCommand(CheckObsAsync, () => !IsBusy);
        StartCameraCommand = new AsyncRelayCommand(StartCameraAsync, () => !IsBusy);
        StopCameraCommand = new AsyncRelayCommand(
            StopCameraAsync,
            () => !IsBusy && CameraRunning);
    }

    public AppSettings Settings
    {
        get => _settings;
        private set => SetProperty(ref _settings, value);
    }

    public string Status
    {
        get => _status;
        private set => SetProperty(ref _status, value);
    }

    public string ConnectionCode
    {
        get => _connectionCode;
        private set => SetProperty(ref _connectionCode, value);
    }

    public string StatusColor
    {
        get => _statusColor;
        private set => SetProperty(ref _statusColor, value);
    }

    public string SenderUrl
    {
        get => _senderUrl;
        private set => SetProperty(ref _senderUrl, value);
    }

    public string ReceiverUrl
    {
        get => _receiverUrl;
        private set => SetProperty(ref _receiverUrl, value);
    }

    public ImageSource? SenderQrImage
    {
        get => _senderQrImage;
        private set => SetProperty(ref _senderQrImage, value);
    }

    public bool IsBusy
    {
        get => _isBusy;
        private set
        {
            if (SetProperty(ref _isBusy, value))
            {
                RaiseCommandStates();
            }
        }
    }

    public bool CameraRunning
    {
        get => _cameraRunning;
        private set
        {
            if (SetProperty(ref _cameraRunning, value))
            {
                RaiseCommandStates();
            }
        }
    }

    public ICommand GenerateCommand { get; }

    public ICommand CopyConnectionCodeCommand { get; }

    public ICommand CopySenderUrlCommand { get; }

    public ICommand CopyReceiverUrlCommand { get; }

    public ICommand OpenSenderUrlCommand { get; }

    public ICommand SaveSettingsCommand { get; }

    public ICommand ConnectObsCommand { get; }

    public ICommand StartCameraCommand { get; }

    public ICommand StopCameraCommand { get; }

    public async Task InitializeAsync()
    {
        try
        {
            Settings = await _settingsStore.LoadAsync(_lifetime.Token);
            GenerateProfile();
            SetStatus("Готово. Настройте адреса, откройте sender на телефоне и запустите камеру.");
        }
        catch (Exception exception)
        {
            SetStatus(
                $"Не удалось загрузить настройки: {FriendlyMessage(exception)}",
                isError: true);
        }
    }

    public async ValueTask DisposeAsync()
    {
        _lifetime.Cancel();
        if (_obsClient is not null)
        {
            await _obsClient.DisposeAsync();
        }

        _lifetime.Dispose();
    }

    private void GenerateProfile()
    {
        try
        {
            ApplyProfile(_roomLinkService.Create(Settings));
            SetStatus("Создана новая комната. Отсканируйте QR или скопируйте код.");
        }
        catch (Exception exception)
        {
            SetStatus($"Проверьте адреса: {FriendlyMessage(exception)}", isError: true);
        }
    }

    private async Task SaveSettingsAsync()
    {
        await RunBusyAsync(
            async () =>
            {
                NormalizeAndValidateSettings();
                RefreshExistingProfile();
                await _settingsStore.SaveAsync(Settings.Copy(), _lifetime.Token);
                SetStatus("Настройки сохранены.");
            });
    }

    private async Task CheckObsAsync()
    {
        await RunBusyAsync(
            async () =>
            {
                NormalizeAndValidateSettings();
                await EnsureObsConnectedAsync(launchIfMissing: true);
                CameraRunning = await _obsSceneService.IsVirtualCameraActiveAsync(
                    _obsClient!,
                    _lifetime.Token);
                SetStatus(
                    CameraRunning
                        ? "OBS подключён. OBS Virtual Camera уже запущена."
                        : "OBS подключён. Виртуальная камера сейчас остановлена.");
            });
    }

    private async Task StartCameraAsync()
    {
        await RunBusyAsync(
            async () =>
            {
                NormalizeAndValidateSettings();
                RefreshExistingProfile();
                await _settingsStore.SaveAsync(Settings.Copy(), _lifetime.Token);

                SetStatus("Подключение к OBS…", isWorking: true);
                await EnsureObsConnectedAsync(launchIfMissing: true);

                SetStatus("Создание сцены и browser source в OBS…", isWorking: true);
                var result = await _obsSceneService.PrepareAsync(
                    _obsClient!,
                    Settings,
                    ReceiverUrl,
                    _lifetime.Token);

                _ = await _obsSceneService.StartVirtualCameraAsync(
                    _obsClient!,
                    _lifetime.Token);
                CameraRunning = true;

                var details = result.SceneCreated || result.SourceCreated
                    ? $" Сцена «{Settings.SceneName}» настроена."
                    : string.Empty;
                SetStatus(
                    $"OBS Virtual Camera запущена.{details} Теперь выберите её в NVIDIA Broadcast.");
            });
    }

    private async Task StopCameraAsync()
    {
        await RunBusyAsync(
            async () =>
            {
                NormalizeAndValidateSettings();
                await EnsureObsConnectedAsync(launchIfMissing: false);
                _ = await _obsSceneService.StopVirtualCameraAsync(
                    _obsClient!,
                    _lifetime.Token);
                CameraRunning = false;
                SetStatus("OBS Virtual Camera остановлена.");
            });
    }

    private async Task EnsureObsConnectedAsync(bool launchIfMissing)
    {
        var connectionKey =
            $"{Settings.ObsHost.Trim()}:{Settings.ObsPort}:{Settings.ObsPassword}";
        if (_obsClient is { IsConnected: true } &&
            string.Equals(connectionKey, _obsConnectionKey, StringComparison.Ordinal))
        {
            return;
        }

        if (_obsClient is not null)
        {
            await _obsClient.DisposeAsync();
            _obsClient = null;
            _obsConnectionKey = null;
        }

        var started = false;
        if (launchIfMissing && IsLocalObsHost(Settings.ObsHost))
        {
            var processResult = await _obsProcessService.EnsureRunningAsync(_lifetime.Token);
            started = processResult.Started;
            if (started)
            {
                SetStatus("OBS запущен свёрнутым. Ожидание obs-websocket…", isWorking: true);
            }
        }

        var attempts = started ? 20 : 1;
        Exception? lastError = null;
        for (var attempt = 1; attempt <= attempts; attempt++)
        {
            var client = _obsClientFactory();
            try
            {
                await client.ConnectAsync(
                    Settings.ObsHost,
                    Settings.ObsPort,
                    Settings.ObsPassword,
                    _lifetime.Token);
                _obsClient = client;
                _obsConnectionKey = connectionKey;
                return;
            }
            catch (Exception exception)
            {
                lastError = exception;
                await client.DisposeAsync();
                if (attempt < attempts)
                {
                    await Task.Delay(TimeSpan.FromMilliseconds(750), _lifetime.Token);
                }
            }
        }

        throw new ObsConnectionException(
            "OBS не принял WebSocket-соединение. Проверьте Tools → WebSocket Server Settings, port и password.",
            lastError ?? new InvalidOperationException("Неизвестная ошибка OBS."));
    }

    private void NormalizeAndValidateSettings()
    {
        var errors = SettingsValidator.Validate(Settings);
        if (errors.Count > 0)
        {
            throw new InvalidOperationException(string.Join(" ", errors));
        }

        Settings.PublicPwaUrl = RoomLinkService.NormalizePwaBase(Settings.PublicPwaUrl);
        Settings.SignalingUrl = RoomLinkService.NormalizeSignalingUrl(Settings.SignalingUrl);
        Settings.ObsHost = Settings.ObsHost.Trim();
        Settings.SceneName = Settings.SceneName.Trim();
        Settings.SourceName = Settings.SourceName.Trim();
        OnPropertyChanged(nameof(Settings));
    }

    private void RefreshExistingProfile()
    {
        _profile ??= _roomLinkService.Create(Settings);
        ApplyProfile(_roomLinkService.Build(Settings, _profile.Room, _profile.Secret));
    }

    private void ApplyProfile(ConnectionProfile profile)
    {
        _profile = profile;
        ConnectionCode = profile.ConnectionCode;
        SenderUrl = profile.SenderUrl;
        ReceiverUrl = profile.ReceiverUrl;
        SenderQrImage = LoadImage(_qrCodeService.CreatePng(profile.SenderUrl));
        RaiseCommandStates();
    }

    private void Copy(string value, string successStatus)
    {
        try
        {
            _desktopActions.CopyText(value);
            SetStatus(successStatus);
        }
        catch (Exception exception)
        {
            SetStatus(
                $"Не удалось скопировать: {FriendlyMessage(exception)}",
                isError: true);
        }
    }

    private void OpenSenderUrl()
    {
        try
        {
            _desktopActions.OpenUrl(SenderUrl);
            SetStatus("Sender открыт в браузере.");
        }
        catch (Exception exception)
        {
            SetStatus(
                $"Не удалось открыть браузер: {FriendlyMessage(exception)}",
                isError: true);
        }
    }

    private async Task RunBusyAsync(Func<Task> action)
    {
        IsBusy = true;
        try
        {
            await action();
        }
        catch (OperationCanceledException) when (_lifetime.IsCancellationRequested)
        {
        }
        catch (Exception exception)
        {
            CameraRunning = false;
            SetStatus(FriendlyMessage(exception), isError: true);
        }
        finally
        {
            IsBusy = false;
        }
    }

    private void RaiseCommandStates()
    {
        foreach (var command in new ICommand[]
                 {
                     GenerateCommand,
                     CopyConnectionCodeCommand,
                     CopySenderUrlCommand,
                     CopyReceiverUrlCommand,
                     OpenSenderUrlCommand,
                     SaveSettingsCommand,
                     ConnectObsCommand,
                     StartCameraCommand,
                     StopCameraCommand
                 })
        {
            switch (command)
            {
                case RelayCommand relay:
                    relay.RaiseCanExecuteChanged();
                    break;
                case AsyncRelayCommand asyncRelay:
                    asyncRelay.RaiseCanExecuteChanged();
                    break;
            }
        }
    }

    private void SetStatus(string message, bool isError = false, bool isWorking = false)
    {
        Status = message;
        StatusColor = isError
            ? "#F0798D"
            : isWorking
                ? "#8190FF"
                : "#70D6A7";
    }

    private static bool IsLocalObsHost(string host) =>
        string.Equals(host.Trim(), "localhost", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(host.Trim(), "127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(host.Trim(), "::1", StringComparison.OrdinalIgnoreCase);

    private static ImageSource LoadImage(byte[] png)
    {
        using var stream = new MemoryStream(png, writable: false);
        var image = new BitmapImage();
        image.BeginInit();
        image.CacheOption = BitmapCacheOption.OnLoad;
        image.StreamSource = stream;
        image.EndInit();
        image.Freeze();
        return image;
    }

    private static string FriendlyMessage(Exception exception)
    {
        var current = exception;
        while (current.InnerException is not null &&
               current is ObsConnectionException)
        {
            current = current.InnerException;
        }

        return current switch
        {
            WebSocketException =>
                "Не удалось подключиться к OBS. Проверьте, что obs-websocket включён и слушает указанный port.",
            SocketException =>
                "OBS WebSocket недоступен на указанном host/port.",
            UnauthorizedAccessException =>
                "Недостаточно прав для этой операции.",
            _ => exception.Message
        };
    }
}
