param([string[]]$PlaywrightArguments = @())

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$attestorPath = Join-Path $repoRoot "supabase/.temp/flow-mvp/keys/attestor.json"
$runtimeEmitter = Join-Path $repoRoot "supabase/.temp/flow-mvp/emit-runtime-env.py"

function Assert-LoopbackHttp([string]$value, [string]$label) {
  $parsed = $null
  if (-not [Uri]::TryCreate($value, [UriKind]::Absolute, [ref]$parsed) -or
      $parsed.Scheme -ne "http" -or
      $parsed.Host -notin @("127.0.0.1", "localhost", "::1")) {
    throw "$label must be an HTTP loopback URL."
  }
}

if (-not (Test-Path -LiteralPath $runtimeEmitter) -or -not (Test-Path -LiteralPath $attestorPath)) {
  throw "The isolated local Supabase runtime or local-only attestor is unavailable."
}
if (-not (Test-Path -LiteralPath (Join-Path $repoRoot "node_modules/playwright-core/.local-browsers/chromium-1259"))) {
  throw "Project-local Playwright Chromium is not installed."
}

$driveMatch = [Regex]::Match($repoRoot, '^([A-Za-z]):\\(.*)$')
if (-not $driveMatch.Success) { throw "The project path cannot be mapped to the isolated WSL workspace." }
$wslDrive = $driveMatch.Groups[1].Value.ToLowerInvariant()
$wslRelativePath = $driveMatch.Groups[2].Value.Replace('\', '/')
$wslRoot = "/mnt/$wslDrive/$wslRelativePath"
$wslEmitter = "$wslRoot/supabase/.temp/flow-mvp/emit-runtime-env.py"
$runtimeLines = & wsl.exe -d Ubuntu-24.04 -- python3 $wslEmitter 2>$null
if ($LASTEXITCODE -ne 0) { throw "The isolated local Supabase runtime settings could not be read." }

$runtimeValues = @{}
foreach ($line in $runtimeLines) {
  $parts = $line -split "=", 2
  if ($parts.Count -eq 2) { $runtimeValues[$parts[0]] = $parts[1] }
}
if (-not $runtimeValues.API_URL -or -not $runtimeValues.PUBLISHABLE_KEY -or -not $runtimeValues.SECRET_KEY) {
  throw "The isolated local Supabase runtime settings were incomplete."
}
Assert-LoopbackHttp $runtimeValues.API_URL "Supabase API URL"

$attestorBytes = [byte[]](Get-Content -LiteralPath $attestorPath -Raw | ConvertFrom-Json)
if ($attestorBytes.Length -ne 64) { throw "The local-only attestor key is invalid." }

Push-Location $repoRoot
try {
  $env:NEXT_PUBLIC_SUPABASE_URL = $runtimeValues.API_URL
  $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $runtimeValues.PUBLISHABLE_KEY
  $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $runtimeValues.PUBLISHABLE_KEY
  $env:SUPABASE_SECRET_KEY = $runtimeValues.SECRET_KEY
  $env:PROOFFLOW_ESCROW_RPC_URL = "http://127.0.0.1:8899"
  $env:NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL = "http://127.0.0.1:8899"
  $env:PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64 = [Convert]::ToBase64String($attestorBytes)
  $env:PROOFFLOW_BROWSER_ACCEPTANCE = "1"
  $env:PLAYWRIGHT_BROWSERS_PATH = "0"
  npm.cmd run test:browser:local -- @PlaywrightArguments
  exit $LASTEXITCODE
} finally {
  foreach ($name in @("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SECRET_KEY", "PROOFFLOW_ESCROW_RPC_URL", "NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL", "PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64", "PROOFFLOW_BROWSER_ACCEPTANCE", "PLAYWRIGHT_BROWSERS_PATH")) {
    Remove-Item -Path "Env:$name" -ErrorAction SilentlyContinue
  }
  Pop-Location
}
