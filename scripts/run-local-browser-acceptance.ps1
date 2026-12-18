param(
  [string[]]$PlaywrightArguments = @(),
  [string]$StackId = "c750752fdb633abc52d8f5cc6f01d30f83786712c4a5b20a65d7d788683a4148",
  [string]$ExpectedApiUrl = "http://127.0.0.1:56321"
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$attestorPath = Join-Path $repoRoot "supabase/.temp/flow-mvp/keys/attestor.json"

function Assert-LoopbackHttp([string]$value, [string]$label) {
  $parsed = $null
  if (-not [Uri]::TryCreate($value, [UriKind]::Absolute, [ref]$parsed) -or
      $parsed.Scheme -ne "http" -or
      $parsed.Host -notin @("127.0.0.1", "localhost", "::1")) {
    throw "$label must be an HTTP loopback URL."
  }
}

if (-not (Test-Path -LiteralPath $attestorPath)) {
  throw "The isolated local Supabase runtime or local-only attestor is unavailable."
}
if (-not (Test-Path -LiteralPath (Join-Path $repoRoot "node_modules/playwright-core/.local-browsers/chromium-1259"))) {
  throw "Project-local Playwright Chromium is not installed."
}

# Native stack names can repeat across branches. Pin the intended local volume by ID.
$runtimeLines = & wsl.exe -d Ubuntu-24.04 -- env SUPABASE_TELEMETRY_DISABLED=1 SUPABASE_EXPERIMENTAL_STACK_ENABLED=1 /home/somesh/.local/bin/supabase stack status --stack $StackId --env 2>$null
if ($LASTEXITCODE -ne 0) { throw "The isolated local Supabase runtime settings could not be read." }

$runtimeValues = @{}
foreach ($line in $runtimeLines) {
  $parts = $line -split "=", 2
  if ($parts.Count -eq 2 -and $parts[0] -in @("API_URL","PUBLISHABLE_KEY","SECRET_KEY")) { $runtimeValues[$parts[0]] = $parts[1].Trim().Trim([char]39).Trim([char]34) }
}
if (-not $runtimeValues.API_URL -or -not $runtimeValues.PUBLISHABLE_KEY -or -not $runtimeValues.SECRET_KEY) {
  throw "The isolated local Supabase runtime settings were incomplete."
}
Assert-LoopbackHttp $runtimeValues.API_URL "Supabase API URL"
if ($runtimeValues.API_URL.TrimEnd('/') -ne $ExpectedApiUrl.TrimEnd('/')) { throw "Unexpected local stack endpoint." }

$attestorBytes = [byte[]](Get-Content -LiteralPath $attestorPath -Raw | ConvertFrom-Json)
if ($attestorBytes.Length -ne 64) { throw "The local-only attestor key is invalid." }

Push-Location $repoRoot
try {
  $env:NEXT_PUBLIC_SUPABASE_URL = $runtimeValues.API_URL
  $env:PROOFFLOW_BROWSER_SUPABASE_URL = $ExpectedApiUrl.TrimEnd('/')
  $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $runtimeValues.PUBLISHABLE_KEY
  $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $runtimeValues.PUBLISHABLE_KEY
  $env:SUPABASE_SECRET_KEY = $runtimeValues.SECRET_KEY
  $env:PROOFFLOW_ESCROW_RPC_URL = "http://127.0.0.1:8999"
  $env:NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL = "http://127.0.0.1:8999"
  $env:PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64 = [Convert]::ToBase64String($attestorBytes)
  $env:PROOFFLOW_BROWSER_ACCEPTANCE = "1"
  $env:PLAYWRIGHT_BROWSERS_PATH = "0"
  if ($PlaywrightArguments.Count -eq 0) {
    npm.cmd run test:browser:local -- tests/browser/lifecycle-acceptance.spec.ts
  } else {
    npm.cmd run test:browser:local -- @PlaywrightArguments
  }
  exit $LASTEXITCODE
} finally {
  foreach ($name in @("NEXT_PUBLIC_SUPABASE_URL", "PROOFFLOW_BROWSER_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SECRET_KEY", "PROOFFLOW_ESCROW_RPC_URL", "NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL", "PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64", "PROOFFLOW_BROWSER_ACCEPTANCE", "PLAYWRIGHT_BROWSERS_PATH")) {
    Remove-Item -Path "Env:$name" -ErrorAction SilentlyContinue
  }
  Pop-Location
}
