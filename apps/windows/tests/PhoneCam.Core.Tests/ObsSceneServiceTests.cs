using System.Text.Json;
using PhoneCam.Core.Models;
using PhoneCam.Core.Obs;

namespace PhoneCam.Core.Tests;

public sealed class ObsSceneServiceTests
{
    [Fact]
    public async Task PrepareAsync_CreatesMissingSceneAndBrowserSource()
    {
        await using var client = new FakeObsClient(
            new Dictionary<string, Func<JsonElement>>
            {
                ["GetSceneList"] = () => Json("""{"scenes":[]}"""),
                ["GetInputList"] = () => Json("""{"inputs":[]}""")
            });
        var service = new ObsSceneService();

        var result = await service.PrepareAsync(
            client,
            Settings(),
            "https://example.test/receive/#room=x");

        Assert.True(result.SceneCreated);
        Assert.True(result.SourceCreated);
        Assert.Equal(
            new[]
            {
                "GetSceneList",
                "CreateScene",
                "GetInputList",
                "CreateInput",
                "SetCurrentProgramScene"
            },
            client.Requests.Select(request => request.Type));

        var createInput = client.Requests.Single(request => request.Type == "CreateInput");
        var createScene = client.Requests.Single(request => request.Type == "CreateScene");
        Assert.Equal(
            "ShuviDoulaCamera",
            createScene.Data.GetProperty("sceneName").GetString());
        Assert.Equal(
            "ShuviDoulaCamera Receiver",
            createInput.Data.GetProperty("inputName").GetString());
        Assert.Equal(
            "https://example.test/receive/#room=x",
            createInput.Data.GetProperty("inputSettings").GetProperty("url").GetString());
        Assert.Equal(
            60,
            createInput.Data.GetProperty("inputSettings").GetProperty("fps").GetInt32());
    }

    [Fact]
    public async Task PrepareAsync_UpdatesExistingSourceAndAddsItToSceneWhenMissing()
    {
        await using var client = new FakeObsClient(
            new Dictionary<string, Func<JsonElement>>
            {
                ["GetSceneList"] = () =>
                    Json("""{"scenes":[{"sceneName":"ShuviDoulaCamera"}]}"""),
                ["GetInputList"] = () =>
                    Json("""{"inputs":[{"inputName":"ShuviDoulaCamera Receiver","inputKind":"browser_source"}]}"""),
                ["GetSceneItemId"] = () =>
                    throw new ObsRequestException("GetSceneItemId", 600, "not found")
            });
        var service = new ObsSceneService();

        var result = await service.PrepareAsync(
            client,
            Settings(),
            "https://example.test/receive/#room=y");

        Assert.False(result.SceneCreated);
        Assert.False(result.SourceCreated);
        Assert.Contains(client.Requests, request => request.Type == "SetInputSettings");
        Assert.Contains(client.Requests, request => request.Type == "CreateSceneItem");
        Assert.Equal("SetCurrentProgramScene", client.Requests[^1].Type);
    }

    [Fact]
    public async Task StartAndStopVirtualCamera_AreIdempotent()
    {
        var active = false;
        await using var client = new FakeObsClient(
            new Dictionary<string, Func<JsonElement>>
            {
                ["GetVirtualCamStatus"] = () =>
                    Json($$"""{"outputActive":{{active.ToString().ToLowerInvariant()}}}"""),
                ["StartVirtualCam"] = () =>
                {
                    active = true;
                    return Json("{}");
                },
                ["StopVirtualCam"] = () =>
                {
                    active = false;
                    return Json("{}");
                }
            });
        var service = new ObsSceneService();

        Assert.True(await service.StartVirtualCameraAsync(client));
        Assert.False(await service.StartVirtualCameraAsync(client));
        Assert.True(await service.StopVirtualCameraAsync(client));
        Assert.False(await service.StopVirtualCameraAsync(client));
    }

    private static AppSettings Settings() =>
        new()
        {
            SceneName = "ShuviDoulaCamera",
            SourceName = "ShuviDoulaCamera Receiver",
            Width = 1920,
            Height = 1080,
            FrameRate = 60
        };

    private static JsonElement Json(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }

    private sealed class FakeObsClient : IObsWebSocketClient
    {
        private readonly IReadOnlyDictionary<string, Func<JsonElement>> _responses;

        public FakeObsClient(IReadOnlyDictionary<string, Func<JsonElement>> responses)
        {
            _responses = responses;
        }

        public bool IsConnected => true;

        public List<Request> Requests { get; } = [];

        public Task ConnectAsync(
            string host,
            int port,
            string password,
            CancellationToken cancellationToken = default) =>
            Task.CompletedTask;

        public Task<JsonElement> SendRequestAsync(
            string requestType,
            object? requestData = null,
            CancellationToken cancellationToken = default)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var data = JsonSerializer.SerializeToElement(requestData ?? new { });
            Requests.Add(new Request(requestType, data));
            return Task.FromResult(
                _responses.TryGetValue(requestType, out var response)
                    ? response()
                    : Json("{}"));
        }

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    private sealed record Request(string Type, JsonElement Data);
}
