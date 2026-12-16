$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$aiEnvPath = Join-Path $repoRoot 'ai-service/.env'
if (-not (Test-Path -LiteralPath $aiEnvPath)) {
    throw 'Missing ai-service/.env. Create it from ai-service/.env.example and set AGROAI_AI_SERVICE_KEY.'
}

$keyLine = Get-Content -LiteralPath $aiEnvPath | Where-Object { $_ -match '^\s*AGROAI_AI_SERVICE_KEY\s*=' } | Select-Object -Last 1
if (-not $keyLine) {
    throw 'ai-service/.env must define AGROAI_AI_SERVICE_KEY for local backend-to-AI authentication.'
}

$serviceKey = ($keyLine -replace '^\s*AGROAI_AI_SERVICE_KEY\s*=\s*', '').Trim()
if ($serviceKey.Length -ge 2 -and (($serviceKey.StartsWith('"') -and $serviceKey.EndsWith('"')) -or ($serviceKey.StartsWith("'") -and $serviceKey.EndsWith("'")))) {
    $serviceKey = $serviceKey.Substring(1, $serviceKey.Length - 2)
}
if ([string]::IsNullOrWhiteSpace($serviceKey)) {
    throw 'AGROAI_AI_SERVICE_KEY in ai-service/.env is empty. Set the same shared service key for local backend and AI service.'
}

# The key stays in this process environment and is inherited by Spring Boot. Never print it.
$previousServiceKey = $env:AGROAI_AI_SERVICE_KEY
$env:AGROAI_AI_SERVICE_KEY = $serviceKey
Push-Location $PSScriptRoot
try {
    & .\mvnw.cmd spring-boot:run
    exit $LASTEXITCODE
}
finally {
    Pop-Location
    if ($null -ne $previousServiceKey) {
        $env:AGROAI_AI_SERVICE_KEY = $previousServiceKey
    } else {
        Remove-Item Env:AGROAI_AI_SERVICE_KEY -ErrorAction SilentlyContinue
    }
    Remove-Variable serviceKey -ErrorAction SilentlyContinue
    Remove-Variable previousServiceKey -ErrorAction SilentlyContinue
}
