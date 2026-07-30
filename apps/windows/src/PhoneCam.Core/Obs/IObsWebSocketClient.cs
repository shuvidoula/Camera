using System.Text.Json;

namespace PhoneCam.Core.Obs;

public interface IObsWebSocketClient : IAsyncDisposable
{
    bool IsConnected { get; }

    Task ConnectAsync(
        string host,
        int port,
        string password,
        CancellationToken cancellationToken = default);

    Task<JsonElement> SendRequestAsync(
        string requestType,
        object? requestData = null,
        CancellationToken cancellationToken = default);
}
