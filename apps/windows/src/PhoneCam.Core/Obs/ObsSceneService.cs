using System.Text.Json;
using PhoneCam.Core.Models;

namespace PhoneCam.Core.Obs;

public sealed class ObsSceneService
{
    public async Task<ObsSetupResult> PrepareAsync(
        IObsWebSocketClient client,
        AppSettings settings,
        string receiverUrl,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(client);
        ArgumentNullException.ThrowIfNull(settings);
        ArgumentException.ThrowIfNullOrWhiteSpace(receiverUrl);

        var sceneCreated = await EnsureSceneAsync(client, settings.SceneName, cancellationToken)
            .ConfigureAwait(false);
        var sourceCreated = await EnsureBrowserSourceAsync(
                client,
                settings,
                receiverUrl,
                cancellationToken)
            .ConfigureAwait(false);

        if (!sourceCreated)
        {
            await EnsureSceneItemAsync(
                    client,
                    settings.SceneName,
                    settings.SourceName,
                    cancellationToken)
                .ConfigureAwait(false);
        }

        await client.SendRequestAsync(
                "SetCurrentProgramScene",
                new { sceneName = settings.SceneName },
                cancellationToken)
            .ConfigureAwait(false);

        return new ObsSetupResult(sceneCreated, sourceCreated);
    }

    public async Task<bool> StartVirtualCameraAsync(
        IObsWebSocketClient client,
        CancellationToken cancellationToken = default)
    {
        if (await IsVirtualCameraActiveAsync(client, cancellationToken).ConfigureAwait(false))
        {
            return false;
        }

        await client.SendRequestAsync("StartVirtualCam", cancellationToken: cancellationToken)
            .ConfigureAwait(false);
        return true;
    }

    public async Task<bool> StopVirtualCameraAsync(
        IObsWebSocketClient client,
        CancellationToken cancellationToken = default)
    {
        if (!await IsVirtualCameraActiveAsync(client, cancellationToken).ConfigureAwait(false))
        {
            return false;
        }

        await client.SendRequestAsync("StopVirtualCam", cancellationToken: cancellationToken)
            .ConfigureAwait(false);
        return true;
    }

    public async Task<bool> IsVirtualCameraActiveAsync(
        IObsWebSocketClient client,
        CancellationToken cancellationToken = default)
    {
        var status = await client.SendRequestAsync(
                "GetVirtualCamStatus",
                cancellationToken: cancellationToken)
            .ConfigureAwait(false);
        return status.TryGetProperty("outputActive", out var active) && active.GetBoolean();
    }

    private static async Task<bool> EnsureSceneAsync(
        IObsWebSocketClient client,
        string sceneName,
        CancellationToken cancellationToken)
    {
        var response = await client.SendRequestAsync(
                "GetSceneList",
                cancellationToken: cancellationToken)
            .ConfigureAwait(false);

        if (ContainsNamedItem(response, "scenes", "sceneName", sceneName))
        {
            return false;
        }

        await client.SendRequestAsync(
                "CreateScene",
                new { sceneName },
                cancellationToken)
            .ConfigureAwait(false);
        return true;
    }

    private static async Task<bool> EnsureBrowserSourceAsync(
        IObsWebSocketClient client,
        AppSettings settings,
        string receiverUrl,
        CancellationToken cancellationToken)
    {
        var response = await client.SendRequestAsync(
                "GetInputList",
                cancellationToken: cancellationToken)
            .ConfigureAwait(false);

        var inputSettings = new
        {
            url = receiverUrl,
            width = settings.Width,
            height = settings.Height,
            fps = settings.FrameRate,
            shutdown = false,
            restart_when_active = true,
            reroute_audio = false
        };

        var existingInput = FindNamedItem(
            response,
            "inputs",
            "inputName",
            settings.SourceName);
        if (existingInput is null)
        {
            await client.SendRequestAsync(
                    "CreateInput",
                    new
                    {
                        sceneName = settings.SceneName,
                        inputName = settings.SourceName,
                        inputKind = "browser_source",
                        inputSettings,
                        sceneItemEnabled = true
                    },
                    cancellationToken)
                .ConfigureAwait(false);
            return true;
        }

        var inputKind = existingInput.Value.TryGetProperty("inputKind", out var kind)
            ? kind.GetString()
            : null;
        if (!string.Equals(inputKind, "browser_source", StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"OBS-источник '{settings.SourceName}' уже существует, но это не Browser Source. " +
                "Переименуйте существующий источник или укажите другое имя.");
        }

        await client.SendRequestAsync(
                "SetInputSettings",
                new
                {
                    inputName = settings.SourceName,
                    inputSettings,
                    overlay = true
                },
                cancellationToken)
            .ConfigureAwait(false);
        return false;
    }

    private static async Task EnsureSceneItemAsync(
        IObsWebSocketClient client,
        string sceneName,
        string sourceName,
        CancellationToken cancellationToken)
    {
        try
        {
            var response = await client.SendRequestAsync(
                    "GetSceneItemId",
                    new { sceneName, sourceName },
                    cancellationToken)
                .ConfigureAwait(false);
            if (response.TryGetProperty("sceneItemId", out var sceneItemId))
            {
                await client.SendRequestAsync(
                        "SetSceneItemEnabled",
                        new
                        {
                            sceneName,
                            sceneItemId = sceneItemId.GetInt32(),
                            sceneItemEnabled = true
                        },
                        cancellationToken)
                    .ConfigureAwait(false);
            }
        }
        catch (ObsRequestException)
        {
            await client.SendRequestAsync(
                    "CreateSceneItem",
                    new
                    {
                        sceneName,
                        sourceName,
                        sceneItemEnabled = true
                    },
                    cancellationToken)
                .ConfigureAwait(false);
        }
    }

    private static bool ContainsNamedItem(
        JsonElement response,
        string collectionProperty,
        string nameProperty,
        string expectedName) =>
        FindNamedItem(response, collectionProperty, nameProperty, expectedName) is not null;

    private static JsonElement? FindNamedItem(
        JsonElement response,
        string collectionProperty,
        string nameProperty,
        string expectedName)
    {
        if (!response.TryGetProperty(collectionProperty, out var items) ||
            items.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        foreach (var item in items.EnumerateArray())
        {
            if (item.TryGetProperty(nameProperty, out var name) &&
                string.Equals(name.GetString(), expectedName, StringComparison.Ordinal))
            {
                return item;
            }
        }

        return null;
    }
}

public sealed record ObsSetupResult(bool SceneCreated, bool SourceCreated);
