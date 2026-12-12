param(
    [string]$Endpoint = "https://fb27ae506c5ae6ba0cad623d2b5d1536.r2.cloudflarestorage.com",
    [string]$Bucket = "agroai-private-media"
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $repoRoot "backend"
$targetEnvVars = @(
    "AGROAI_LIVE_R2_SMOKE",
    "AGROAI_STORAGE_PROVIDER",
    "AGROAI_R2_ENDPOINT",
    "AGROAI_R2_PRIVATE_BUCKET",
    "AGROAI_R2_ACCESS_KEY_ID",
    "AGROAI_R2_SECRET_ACCESS_KEY"
)

# Clear any stale credentials from the current process before prompting.
foreach ($name in $targetEnvVars) {
    Remove-Item "Env:$name" -ErrorAction SilentlyContinue
}

$accessKey = ""
$secretSecure = $null
$secretPlain = ""

try {
    $rawAccessKey = Read-Host "Enter NEW Cloudflare R2 Access Key ID (for bucket '$Bucket')"
    $accessKey = if ($null -ne $rawAccessKey) { $rawAccessKey.Trim() } else { "" }
    if ([string]::IsNullOrWhiteSpace($accessKey)) {
        throw "Access Key ID is required."
    }

    $secretSecure = Read-Host "Enter NEW Cloudflare R2 Secret Access Key" -AsSecureString
    $secretPlain = [System.Net.NetworkCredential]::new("", $secretSecure).Password
    if ($null -ne $secretPlain) {
        $secretPlain = $secretPlain.Trim()
    }
    if ([string]::IsNullOrWhiteSpace($secretPlain)) {
        throw "Secret Access Key is required."
    }

    $env:AGROAI_LIVE_R2_SMOKE = "true"
    $env:AGROAI_STORAGE_PROVIDER = "r2"
    $env:AGROAI_R2_ENDPOINT = $Endpoint.Trim()
    $env:AGROAI_R2_PRIVATE_BUCKET = $Bucket.Trim()
    $env:AGROAI_R2_ACCESS_KEY_ID = $accessKey
    $env:AGROAI_R2_SECRET_ACCESS_KEY = $secretPlain

    Write-Host ("Configuration check -> provider={0}, bucket={1}, endpoint={2}, liveOptIn={3}, accessKeyConfigured={4}, secretKeyConfigured={5}" -f `
        $env:AGROAI_STORAGE_PROVIDER, `
        $env:AGROAI_R2_PRIVATE_BUCKET, `
        $env:AGROAI_R2_ENDPOINT, `
        ($env:AGROAI_LIVE_R2_SMOKE -eq "true"), `
        (-not [string]::IsNullOrWhiteSpace($env:AGROAI_R2_ACCESS_KEY_ID)), `
        (-not [string]::IsNullOrWhiteSpace($env:AGROAI_R2_SECRET_ACCESS_KEY)))

    Push-Location $backendDir
    try {
        & .\mvnw.cmd test "-Dtest=R2ImageStorageLiveSmokeTest"
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    } finally {
        Pop-Location
    }
} finally {
    $accessKey = $null
    $secretPlain = $null
    if ($null -ne $secretSecure) {
        $secretSecure.Dispose()
        $secretSecure = $null
    }
    foreach ($name in $targetEnvVars) {
        Remove-Item "Env:$name" -ErrorAction SilentlyContinue
    }
    Write-Host "Process-scoped R2 environment variables cleared."
}
