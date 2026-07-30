[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern("^\d+\.\d+\.\d+$")]
    [string]$Version,

    [string]$PublicPwaUrl,

    [string]$SignalingUrl,

    [ValidateSet("win-x64")]
    [string]$Runtime = "win-x64",

    [switch]$NoRestore
)

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot
$repositoryRoot = (Resolve-Path (Join-Path $projectRoot "..\..")).Path
$publishDirectory = Join-Path $projectRoot "artifacts\ShuviDoulaCamera-$Runtime"
$releaseDirectory = Join-Path $projectRoot "release"
$assetName = "ShuviDoulaCamera-$Runtime.zip"
$archivePath = Join-Path $releaseDirectory $assetName
$checksumPath = "$archivePath.sha256"

if ([string]::IsNullOrWhiteSpace($PublicPwaUrl)) {
    $repository = $env:GITHUB_REPOSITORY
    if ([string]::IsNullOrWhiteSpace($repository) -or -not $repository.Contains("/")) {
        throw "PublicPwaUrl is required outside GitHub Actions."
    }

    $parts = $repository.Split("/", 2)
    $owner = $parts[0]
    $name = $parts[1]
    $userSiteRepository = "$owner.github.io"
    $PublicPwaUrl = if ($name.Equals(
            $userSiteRepository,
            [StringComparison]::OrdinalIgnoreCase)) {
        "https://$owner.github.io"
    }
    else {
        "https://$owner.github.io/$name"
    }
}

if ([string]::IsNullOrWhiteSpace($SignalingUrl)) {
    throw "SignalingUrl is required. Set the SHUVIDOULACAMERA_SIGNALING_URL repository variable."
}

$pwaUri = $null
if (-not [Uri]::TryCreate($PublicPwaUrl.Trim(), [UriKind]::Absolute, [ref]$pwaUri) -or
    $pwaUri.Scheme -ne "https") {
    throw "PublicPwaUrl must be an absolute HTTPS URL."
}

$signalUri = $null
if (-not [Uri]::TryCreate($SignalingUrl.Trim(), [UriKind]::Absolute, [ref]$signalUri) -or
    $signalUri.Scheme -ne "wss") {
    throw "SignalingUrl must be an absolute WSS URL."
}
if ($signalUri.AbsolutePath.TrimEnd("/") -ne "/connect") {
    throw "SignalingUrl must end with /connect."
}

$publishScript = Join-Path $projectRoot "publish.ps1"
if ($NoRestore) {
    & $publishScript -Runtime $Runtime -Version $Version -NoRestore
}
else {
    & $publishScript -Runtime $Runtime -Version $Version
}
if ($LASTEXITCODE -ne 0) {
    throw "ShuviDoulaCamera publish failed."
}

$defaults = [ordered]@{
    PublicPwaUrl = $PublicPwaUrl.TrimEnd("/")
    SignalingUrl = $SignalingUrl.TrimEnd("/")
    ObsHost = "127.0.0.1"
    ObsPort = 4455
    ObsPassword = ""
    SceneName = "ShuviDoulaCamera"
    SourceName = "ShuviDoulaCamera Receiver"
    Width = 1280
    Height = 720
    FrameRate = 60
}

$defaults |
    ConvertTo-Json |
    Set-Content -LiteralPath (Join-Path $publishDirectory "shuvidoulacamera.defaults.json") -Encoding utf8

@"
SHUVIDOULACAMERA $Version
========================

1. Extract this ZIP completely.
2. Install and start OBS Studio 28 or newer.
3. In OBS, open Tools > WebSocket Server Settings:
   enable the server, keep port 4455, and set a password.
4. Start "ShuviDoulaCamera.exe".
5. Enter the OBS password, then click "Save" and "Check OBS".
6. Click "New room" and scan the QR code with your phone.
7. Select a camera profile on the phone and start the camera.
8. In ShuviDoulaCamera, start the virtual camera.

This build is preconfigured for:
PWA: $($defaults.PublicPwaUrl)
Signaling: $($defaults.SignalingUrl)

The complete Russian guide is available in the PWA under "Instructions".
This is a portable app; a separate .NET installation is not required.
"@ |
    Set-Content -LiteralPath (Join-Path $publishDirectory "START-HERE.txt") -Encoding utf8

Copy-Item -LiteralPath (Join-Path $repositoryRoot "LICENSE") `
    -Destination (Join-Path $publishDirectory "LICENSE.txt") -Force
Copy-Item -LiteralPath (Join-Path $repositoryRoot "THIRD_PARTY_NOTICES.md") `
    -Destination (Join-Path $publishDirectory "THIRD_PARTY_NOTICES.txt") -Force

New-Item -ItemType Directory -Force -Path $releaseDirectory | Out-Null
if (Test-Path -LiteralPath $archivePath) {
    Remove-Item -LiteralPath $archivePath -Force
}
if (Test-Path -LiteralPath $checksumPath) {
    Remove-Item -LiteralPath $checksumPath -Force
}

Compress-Archive `
    -Path (Join-Path $publishDirectory "*") `
    -DestinationPath $archivePath `
    -CompressionLevel Optimal

$hash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $assetName" |
    Set-Content -LiteralPath $checksumPath -Encoding ascii

Write-Host "Release package: $archivePath"
Write-Host "SHA-256: $hash"
