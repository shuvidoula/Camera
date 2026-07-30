using System.Windows;
using PhoneCam.Core.Obs;
using PhoneCam.Core.Services;
using PhoneCam.Desktop.Services;
using PhoneCam.Desktop.ViewModels;

namespace PhoneCam.Desktop;

public partial class App : Application
{
    private MainViewModel? _mainViewModel;

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        _mainViewModel = new MainViewModel(
            new JsonSettingsStore(),
            new RoomLinkService(),
            new QrCodeService(),
            new ObsProcessService(),
            new WpfDesktopActions(),
            static () => new ObsWebSocketClient(),
            new ObsSceneService());

        var window = new MainWindow
        {
            DataContext = _mainViewModel
        };
        MainWindow = window;
        window.Show();
        _ = _mainViewModel.InitializeAsync();
    }

    protected override void OnExit(ExitEventArgs e)
    {
        if (_mainViewModel is not null)
        {
            _mainViewModel.DisposeAsync().AsTask().GetAwaiter().GetResult();
        }

        base.OnExit(e);
    }
}
