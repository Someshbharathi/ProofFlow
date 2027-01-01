param(
  [string[]]$PlaywrightArguments = @(),
  [string]$StackId = "5ced1e0f",
  [string]$ExpectedApiUrl = "http://127.0.0.1:56421",
  [string]$ValidatorRpcUrl = "http://127.0.0.1:8999",
  [string]$SupabaseProjectPath = "supabase/.temp/phase5-fresh-20261219/project",
  [string]$LocalAttestorPath = "supabase/.temp/flow-mvp/keys/attestor.json",
  [switch]$DisputeOnly,
  [switch]$AllBrowserAcceptance
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$attestorPath = $null
$attestorJson = $null
$wslCacheRoot = "/home/somesh/.cache/proofflow-runtime/"
if ($LocalAttestorPath.StartsWith($wslCacheRoot, [StringComparison]::Ordinal)) {
  if ($LocalAttestorPath -notmatch '^/home/somesh/\.cache/proofflow-runtime/[A-Za-z0-9._/-]+$' -or $LocalAttestorPath -match '(^|/)\.\.?(/|$)') {
    throw "The isolated WSL attestor path is invalid."
  }
  $attestorJson = & wsl.exe -d Ubuntu-24.04 -- cat -- $LocalAttestorPath 2>$null
  if ($LASTEXITCODE -ne 0) { throw "The isolated local attestor is unavailable." }
} else {
  $attestorPath = [IO.Path]::GetFullPath((Join-Path $repoRoot $LocalAttestorPath))
  $rootPrefixForAttestor = $repoRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
  if (-not $attestorPath.StartsWith($rootPrefixForAttestor, [StringComparison]::OrdinalIgnoreCase)) {
    throw "The local attestor must be inside the repository or isolated WSL cache."
  }
  if (-not (Test-Path -LiteralPath $attestorPath)) { throw "The isolated local attestor is unavailable." }
  $attestorJson = Get-Content -LiteralPath $attestorPath -Raw
}
$dotenvNames = @()
$dotenvPath = Join-Path $repoRoot ".env.local"
if (Test-Path -LiteralPath $dotenvPath) {
  foreach ($line in [System.IO.File]::ReadLines($dotenvPath)) {
    if ($line -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=') { $dotenvNames += $Matches[1] }
  }
}

function Assert-LoopbackHttp([string]$value, [string]$label) {
  $parsed = $null
  if (-not [Uri]::TryCreate($value, [UriKind]::Absolute, [ref]$parsed) -or
      $parsed.Scheme -ne "http" -or
      $parsed.Host -notin @("127.0.0.1", "localhost", "::1") -or
      $parsed.UserInfo -or $parsed.AbsolutePath -ne "/" -or $parsed.Query -or $parsed.Fragment) {
    throw "$label must be an HTTP loopback URL."
  }
}

if (-not (Test-Path -LiteralPath (Join-Path $repoRoot "node_modules/playwright-core/.local-browsers/chromium-1259"))) {
  throw "Project-local Playwright Chromium is not installed."
}

$isWslCacheProject = $SupabaseProjectPath.StartsWith($wslCacheRoot, [StringComparison]::Ordinal)
if ($StackId -notmatch '^(?:[A-Za-z0-9][A-Za-z0-9_-]{2,63}|[a-f0-9]{64})$' -or
    $SupabaseProjectPath -match '(^|[\\/])\.\.([\\/]|$)') {
  throw "The isolated Supabase stack or project path is invalid."
}
if ($isWslCacheProject) {
  if ($SupabaseProjectPath -notmatch '^/home/somesh/\.cache/proofflow-runtime/[A-Za-z0-9._/-]+$') { throw "The isolated WSL Supabase project path is invalid." }
  $linuxProject = $SupabaseProjectPath
} else {
  if ($SupabaseProjectPath -notmatch '^[A-Za-z0-9._\\/-]+$') { throw "The isolated Supabase project path is invalid." }
  $supabaseProject = (Resolve-Path -LiteralPath (Join-Path $repoRoot $SupabaseProjectPath)).Path
  $rootPrefix = $repoRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
  if (-not $supabaseProject.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw "The isolated Supabase project must remain inside the repository workspace." }
  $drive = $repoRoot.Substring(0,1).ToLowerInvariant()
  $linuxRoot = "/mnt/$drive/" + $repoRoot.Substring(3).Replace("\", "/")
  $linuxProject = "$linuxRoot/$($SupabaseProjectPath.Replace("\", "/"))"
}
# Native stack names can repeat across branches. Pin the intended local volume by ID and its project config.
# Windows PowerShell treats the CLI's update notice on stderr as a terminating error under Stop mode.
# Capture it with the process-only settings and expose only the expected keys below.
$previousErrorAction = $ErrorActionPreference
try {
  $ErrorActionPreference = "Continue"
  $runtimeLines = & wsl.exe -d Ubuntu-24.04 -- bash -lc "cd -- '$linuxProject' && env SUPABASE_TELEMETRY_DISABLED=1 SUPABASE_EXPERIMENTAL_STACK_ENABLED=1 /home/somesh/.local/bin/supabase stack status --stack '$StackId' --env" 2>&1
  $stackStatusExit = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $previousErrorAction
}
if ($stackStatusExit -ne 0) { throw "The isolated local Supabase runtime settings could not be read." }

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
Assert-LoopbackHttp $ValidatorRpcUrl "Solana validator URL"

$attestorBytes = [byte[]]($attestorJson -join "" | ConvertFrom-Json)
if ($attestorBytes.Length -ne 64) { throw "The local-only attestor key is invalid." }

Push-Location $repoRoot
try {
  # Next.js loads .env.local automatically. Remove inherited app/runtime variables
  # and predefine its keys as empty before setting only this disposable stack's values.
  $runtimeKeys = @("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SECRET_KEY", "PROOFFLOW_ESCROW_RPC_URL", "NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL", "PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64", "PROOFFLOW_BROWSER_SUPABASE_URL", "PROOFFLOW_BROWSER_ACCEPTANCE", "PLAYWRIGHT_BROWSERS_PATH", "NEXT_TELEMETRY_DISABLED")
  $systemKeys = @("PATH", "PATHEXT", "SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "COMSPEC", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432")
  foreach ($entry in Get-ChildItem Env:) {
    if ($entry.Name -notin $systemKeys -and $entry.Name -notin $runtimeKeys) {
      Remove-Item -Path "Env:$($entry.Name)" -ErrorAction SilentlyContinue
    }
  }
  foreach ($name in $dotenvNames) {
    if ($name -notin $systemKeys) { [Environment]::SetEnvironmentVariable($name, "", "Process") }
  }
  $env:NEXT_PUBLIC_SUPABASE_URL = $runtimeValues.API_URL
  $env:PROOFFLOW_BROWSER_SUPABASE_URL = $ExpectedApiUrl.TrimEnd('/')
  $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $runtimeValues.PUBLISHABLE_KEY
  $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $runtimeValues.PUBLISHABLE_KEY
  $env:SUPABASE_SECRET_KEY = $runtimeValues.SECRET_KEY
  $env:PROOFFLOW_ESCROW_RPC_URL = $ValidatorRpcUrl.TrimEnd('/')
  $env:NEXT_PUBLIC_PROOFFLOW_ESCROW_RPC_URL = $ValidatorRpcUrl.TrimEnd('/')
  $env:PROOFFLOW_LOCAL_ESCROW_ATTESTOR_SECRET_BASE64 = [Convert]::ToBase64String($attestorBytes)
  $env:PROOFFLOW_BROWSER_ACCEPTANCE = "1"
  $env:PLAYWRIGHT_BROWSERS_PATH = "0"
  $env:NEXT_TELEMETRY_DISABLED = "1"
  if ($AllBrowserAcceptance) {
    npm.cmd run test:browser:local -- tests/browser/00-local-escrow-recovery.spec.ts tests/browser/escrow-acceptance.spec.ts tests/browser/lifecycle-acceptance.spec.ts tests/browser/lifecycle-dispute-acceptance.spec.ts tests/browser/zz-finalized-escrow-ui.spec.ts
  } elseif ($PlaywrightArguments.Count -eq 0) {
    if ($DisputeOnly) {
      npm.cmd run test:browser:local -- tests/browser/lifecycle-dispute-acceptance.spec.ts
    } else {
      npm.cmd run test:browser:local -- tests/browser/lifecycle-acceptance.spec.ts tests/browser/lifecycle-dispute-acceptance.spec.ts
    }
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
