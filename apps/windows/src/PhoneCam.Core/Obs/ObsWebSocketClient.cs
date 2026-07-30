using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace PhoneCam.Core.Obs;

public sealed class ObsWebSocketClient : IObsWebSocketClient
{
    private readonly ConcurrentDictionary<string, TaskCompletionSource<JsonElement>> _pending = new();
    private readonly SemaphoreSlim _sendLock = new(1, 1);
    private ClientWebSocket? _socket;
    private CancellationTokenSource? _lifetime;
    private Task? _receiveLoop;

    public bool IsConnected => _socket?.State == WebSocketState.Open;

    public async Task ConnectAsync(
        string host,
        int port,
        string password,
        CancellationToken cancellationToken = default)
    {
        if (IsConnected)
        {
            return;
        }

        await DisposeSocketAsync().ConfigureAwait(false);

        var socket = new ClientWebSocket();
        var lifetime = new CancellationTokenSource();
        try
        {
            var endpoint = BuildEndpoint(host, port);
            await socket.ConnectAsync(endpoint, cancellationToken).ConfigureAwait(false);

            using var hello = await ReceiveJsonAsync(socket, cancellationToken).ConfigureAwait(false);
            if (ReadOpCode(hello.RootElement) != 0)
            {
                throw new ObsConnectionException("OBS не отправил ожидаемое Hello-сообщение.");
            }

            var helloData = hello.RootElement.GetProperty("d");
            var identifyData = new Dictionary<string, object?>
            {
                ["rpcVersion"] = 1,
                ["eventSubscriptions"] = 0
            };

            if (helloData.TryGetProperty("authentication", out var authentication))
            {
                var challenge = authentication.GetProperty("challenge").GetString() ?? string.Empty;
                var salt = authentication.GetProperty("salt").GetString() ?? string.Empty;
                identifyData["authentication"] =
                    ObsAuthentication.CreateResponse(password ?? string.Empty, salt, challenge);
            }

            await SendJsonAsync(
                    socket,
                    new { op = 1, d = identifyData },
                    cancellationToken)
                .ConfigureAwait(false);

            using var identified = await ReceiveJsonAsync(socket, cancellationToken).ConfigureAwait(false);
            if (ReadOpCode(identified.RootElement) != 2)
            {
                throw new ObsConnectionException(
                    "OBS отклонил авторизацию. Проверьте пароль obs-websocket.");
            }

            _socket = socket;
            _lifetime = lifetime;
            _receiveLoop = Task.Run(
                () => ReceiveLoopAsync(socket, lifetime.Token),
                CancellationToken.None);
        }
        catch (Exception exception) when (exception is not ObsConnectionException)
        {
            socket.Dispose();
            lifetime.Dispose();
            throw new ObsConnectionException(
                $"Не удалось подключиться к OBS по ws://{host}:{port}.",
                exception);
        }
        catch
        {
            socket.Dispose();
            lifetime.Dispose();
            throw;
        }
    }

    public async Task<JsonElement> SendRequestAsync(
        string requestType,
        object? requestData = null,
        CancellationToken cancellationToken = default)
    {
        if (_socket is not { State: WebSocketState.Open } socket)
        {
            throw new ObsConnectionException("Соединение с OBS не установлено.");
        }

        var requestId = Guid.NewGuid().ToString("N");
        var completion = new TaskCompletionSource<JsonElement>(
            TaskCreationOptions.RunContinuationsAsynchronously);

        if (!_pending.TryAdd(requestId, completion))
        {
            throw new InvalidOperationException("Не удалось зарегистрировать OBS request.");
        }

        using var requestTimeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        requestTimeout.CancelAfter(TimeSpan.FromSeconds(15));
        var requestToken = requestTimeout.Token;

        using var registration = requestToken.Register(
            () =>
            {
                if (_pending.TryRemove(requestId, out var pending))
                {
                    pending.TrySetCanceled(requestToken);
                }
            });

        try
        {
            await SendJsonAsync(
                    socket,
                    new
                    {
                        op = 6,
                        d = new
                        {
                            requestType,
                            requestId,
                            requestData = requestData ?? new { }
                        }
                    },
                    requestToken)
                .ConfigureAwait(false);

            return await completion.Task.ConfigureAwait(false);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            _pending.TryRemove(requestId, out _);
            throw new ObsConnectionException(
                $"OBS не ответил на '{requestType}' за 15 секунд.");
        }
        catch
        {
            _pending.TryRemove(requestId, out _);
            throw;
        }
    }

    public async ValueTask DisposeAsync()
    {
        await DisposeSocketAsync().ConfigureAwait(false);
        _sendLock.Dispose();
    }

    private static Uri BuildEndpoint(string host, int port)
    {
        if (string.IsNullOrWhiteSpace(host))
        {
            throw new ArgumentException("OBS host не может быть пустым.", nameof(host));
        }

        var normalizedHost = host.Trim();
        if (normalizedHost.StartsWith("ws://", StringComparison.OrdinalIgnoreCase) ||
            normalizedHost.StartsWith("wss://", StringComparison.OrdinalIgnoreCase))
        {
            if (!Uri.TryCreate(normalizedHost, UriKind.Absolute, out var supplied))
            {
                throw new ArgumentException("Некорректный OBS WebSocket URL.", nameof(host));
            }

            var builder = new UriBuilder(supplied);
            if (builder.Port == -1)
            {
                builder.Port = port;
            }

            return builder.Uri;
        }

        return new UriBuilder("ws", normalizedHost, port).Uri;
    }

    private async Task SendJsonAsync(
        ClientWebSocket socket,
        object message,
        CancellationToken cancellationToken)
    {
        var payload = JsonSerializer.SerializeToUtf8Bytes(message);
        await _sendLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            await socket.SendAsync(
                    new ArraySegment<byte>(payload),
                    WebSocketMessageType.Text,
                    true,
                    cancellationToken)
                .ConfigureAwait(false);
        }
        finally
        {
            _sendLock.Release();
        }
    }

    private async Task ReceiveLoopAsync(ClientWebSocket socket, CancellationToken cancellationToken)
    {
        Exception? terminalError = null;
        try
        {
            while (!cancellationToken.IsCancellationRequested &&
                   socket.State == WebSocketState.Open)
            {
                using var document = await ReceiveJsonAsync(socket, cancellationToken).ConfigureAwait(false);
                if (ReadOpCode(document.RootElement) != 7)
                {
                    continue;
                }

                var data = document.RootElement.GetProperty("d");
                var requestId = data.GetProperty("requestId").GetString();
                if (requestId is null || !_pending.TryRemove(requestId, out var completion))
                {
                    continue;
                }

                var status = data.GetProperty("requestStatus");
                if (!status.GetProperty("result").GetBoolean())
                {
                    var requestType = data.GetProperty("requestType").GetString() ?? "unknown";
                    var code = status.GetProperty("code").GetInt32();
                    var comment = status.TryGetProperty("comment", out var commentElement)
                        ? commentElement.GetString()
                        : null;
                    completion.TrySetException(new ObsRequestException(requestType, code, comment));
                    continue;
                }

                var response = data.TryGetProperty("responseData", out var responseData)
                    ? responseData.Clone()
                    : EmptyJsonElement();
                completion.TrySetResult(response);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
        }
        catch (Exception exception)
        {
            terminalError = exception;
        }
        finally
        {
            var error = terminalError is null
                ? new ObsConnectionException("Соединение с OBS закрыто.")
                : new ObsConnectionException("Соединение с OBS неожиданно прервано.", terminalError);
            FailPending(error);
        }
    }

    private async Task DisposeSocketAsync()
    {
        var lifetime = Interlocked.Exchange(ref _lifetime, null);
        var socket = Interlocked.Exchange(ref _socket, null);
        var receiveLoop = Interlocked.Exchange(ref _receiveLoop, null);

        if (lifetime is not null)
        {
            lifetime.Cancel();
        }

        if (socket is not null)
        {
            if (socket.State == WebSocketState.Open)
            {
                try
                {
                    await socket.CloseOutputAsync(
                            WebSocketCloseStatus.NormalClosure,
                            "ShuviDoulaCamera closing",
                            CancellationToken.None)
                        .ConfigureAwait(false);
                }
                catch (WebSocketException)
                {
                }
            }

            socket.Dispose();
        }

        if (receiveLoop is not null)
        {
            try
            {
                await receiveLoop.ConfigureAwait(false);
            }
            catch
            {
            }
        }

        lifetime?.Dispose();
        FailPending(new ObsConnectionException("Соединение с OBS закрыто."));
    }

    private void FailPending(Exception exception)
    {
        foreach (var requestId in _pending.Keys)
        {
            if (_pending.TryRemove(requestId, out var completion))
            {
                completion.TrySetException(exception);
            }
        }
    }

    private static async Task<JsonDocument> ReceiveJsonAsync(
        ClientWebSocket socket,
        CancellationToken cancellationToken)
    {
        const int maxMessageSize = 1024 * 1024;
        var buffer = new byte[16 * 1024];
        using var stream = new MemoryStream();

        while (true)
        {
            var result = await socket.ReceiveAsync(
                    new ArraySegment<byte>(buffer),
                    cancellationToken)
                .ConfigureAwait(false);

            if (result.MessageType == WebSocketMessageType.Close)
            {
                throw new ObsConnectionException(
                    $"OBS закрыл соединение: {result.CloseStatusDescription ?? "без описания"}.");
            }

            if (result.MessageType != WebSocketMessageType.Text)
            {
                throw new ObsConnectionException("OBS отправил неподдерживаемое бинарное сообщение.");
            }

            stream.Write(buffer, 0, result.Count);
            if (stream.Length > maxMessageSize)
            {
                throw new ObsConnectionException("Сообщение OBS превышает допустимый размер.");
            }

            if (result.EndOfMessage)
            {
                return JsonDocument.Parse(stream.ToArray());
            }
        }
    }

    private static int ReadOpCode(JsonElement root)
    {
        if (!root.TryGetProperty("op", out var opCode))
        {
            throw new ObsConnectionException("OBS отправил сообщение без op code.");
        }

        return opCode.GetInt32();
    }

    private static JsonElement EmptyJsonElement()
    {
        using var document = JsonDocument.Parse("{}");
        return document.RootElement.Clone();
    }
}
