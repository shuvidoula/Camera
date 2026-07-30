[CmdletBinding()]
param(
    [ValidateSet("win-x64", "win-arm64")]
    [string]$Runtime = "win-x64",

    [switch]$FrameworkDependent,

    [switch]$NoRestore,

    [ValidatePattern("^\d+\.\d+\.\d+$")]
    [string]$Version
)

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot
$project = Join-Path $projectRoot "src\PhoneCam.Desktop\PhoneCam.Desktop.csproj"
$artifactsRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot "artifacts"))
$output = [IO.Path]::GetFullPath(
    (Join-Path $artifactsRoot "ShuviDoulaCamera-$Runtime"))
$artifactsPrefix = $artifactsRoot.TrimEnd(
    [IO.Path]::DirectorySeparatorChar,
    [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar

if (-not $output.StartsWith(
        $artifactsPrefix,
        [StringComparison]::OrdinalIgnoreCase)) {
    throw "Publish output escaped the artifacts directory."
}

if (Test-Path -LiteralPath $output) {
    Remove-Item -LiteralPath $output -Recurse -Force
}
New-Item -ItemType Directory -Path $output -Force | Out-Null

$arguments = @(
    "publish",
    $project,
    "--configuration", "Release",
    "--runtime", $Runtime,
    "--output", $output,
    "-p:PublishSingleFile=true",
    "-p:IncludeNativeLibrariesForSelfExtract=true",
    "-p:DebugType=None",
    "-p:DebugSymbols=false"
)

if ($FrameworkDependent) {
    $arguments += "--self-contained"
    $arguments += "false"
}
else {
    $arguments += "--self-contained"
    $arguments += "true"
}

if ($Version) {
    $arguments += "-p:Version=$Version"
    $arguments += "-p:InformationalVersion=$Version"
    $arguments += "-p:ContinuousIntegrationBuild=true"
}

if ($NoRestore) {
    $arguments += "--no-restore"
}

dotnet @arguments
if ($LASTEXITCODE -ne 0) {
    throw "dotnet publish failed with exit code $LASTEXITCODE."
}

Write-Host "ShuviDoulaCamera published to: $output"
