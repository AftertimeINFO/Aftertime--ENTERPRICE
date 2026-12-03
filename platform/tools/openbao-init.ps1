<#
.SYNOPSIS
  Aftertime 1.67.0: switches on the secret store OpenBao (service «openbao» of compose.yaml) - once per machine.

.DESCRIPTION
  Idempotent; prints no secret values.
  1. The key of the static seal: <SealDir>\unseal.key (32 random bytes), if there is none.
  2. .env files (-EnvFile, several allowed): COMPOSE_PROFILES gets «openbao», OPENBAO_SEAL_DIR is set.
  3. Starts the container, initialises OpenBao (recovery key 1 of 1), keeps the root token and the recovery key in
     <SealDir>\init.json - move that file to a safe place (password manager) after the setup.
  4. KV v2 «aftertime», policy «aftertime-api» (only aftertime/data|metadata/secrets/*), AppRole «aftertime-api»;
     OPENBAO_ROLE_ID and OPENBAO_SECRET_ID go to the .env files.
  5. -Activate: AFTERTIME_SECRET_STORE=openbao and the API and the worker are recreated. The secrets stay in the
     database until «docker exec aftertime-api-1 python -m app.secret_store migrate --to openbao --apply».

.EXAMPLE
  pwsh -File tools\openbao-init.ps1 -EnvFile ..\..\..\local\platform.env, .env -Activate
#>
[CmdletBinding()]
param(
  [string[]] $EnvFile = @('.env'),
  [string] $SealDir = '',
  [string] $Project = 'aftertime',
  [string] $RootToken = '',
  [switch] $Activate
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$platform = Split-Path -Parent $PSScriptRoot
Push-Location $platform
try {
  $utf8 = [System.Text.UTF8Encoding]::new($false)
  # pwsh -File passes «a, b» as one string: split on commas, drop quotes
  $names = @($EnvFile | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim().Trim("'", '"') } | Where-Object { $_ })
  $files = @($names | ForEach-Object { [System.IO.Path]::GetFullPath((Join-Path $platform $_)) })
  foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath (Split-Path -Parent $file))) { throw "Немає теки для $file" }
  }

  function Get-EnvValue([string] $Path, [string] $Name) {
    if (-not (Test-Path -LiteralPath $Path)) { return '' }
    foreach ($line in [System.IO.File]::ReadAllLines($Path, $utf8)) {
      if ($line -match "^\s*$([regex]::Escape($Name))\s*=(.*)$") { return $Matches[1].Trim() }
    }
    return ''
  }

  function Set-EnvValue([string] $Path, [string] $Name, [string] $Value) {
    $lines = [System.Collections.Generic.List[string]]::new()
    if (Test-Path -LiteralPath $Path) {
      foreach ($line in [System.IO.File]::ReadAllLines($Path, $utf8)) { $lines.Add($line) }
    }
    $found = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
      if ($lines[$i] -match "^\s*$([regex]::Escape($Name))\s*=") { $lines[$i] = "$Name=$Value"; $found = $true }
    }
    if (-not $found) {
      if (-not ($lines | Where-Object { $_ -like '*1.67.0: OpenBao*' })) {
        $lines.Add('')
        $lines.Add('# 1.67.0: OpenBao - сховище секретів (tools/openbao-init.ps1). СЕКРЕТИ: OPENBAO_ROLE_ID, OPENBAO_SECRET_ID.')
      }
      $lines.Add("$Name=$Value")
    }
    [System.IO.File]::WriteAllLines($Path, $lines, $utf8)
  }

  foreach ($file in $files) {
    if (Test-Path -LiteralPath $file) {
      $backup = "$file.bak-$(Get-Date -Format yyyyMMdd-HHmmss)-openbao"
      Copy-Item -LiteralPath $file -Destination $backup
      Write-Host "копія: $backup"
    }
  }

  # 1. the key of the static seal
  if (-not $SealDir) { $SealDir = Get-EnvValue $files[0] 'OPENBAO_SEAL_DIR' }
  if (-not $SealDir) { $SealDir = './openbao/seal' }
  $sealPath = [System.IO.Path]::GetFullPath((Join-Path $platform $SealDir))
  New-Item -ItemType Directory -Force -Path $sealPath | Out-Null
  $keyFile = Join-Path $sealPath 'unseal.key'
  if (-not (Test-Path -LiteralPath $keyFile)) {
    $bytes = [byte[]]::new(32)
    [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    [System.IO.File]::WriteAllBytes($keyFile, $bytes)
    Write-Host "ключ печатки створено: $keyFile"
  } else {
    Write-Host "ключ печатки є: $keyFile"
  }

  # 2. .env: the profile and the seal directory
  foreach ($file in $files) {
    $profiles = @((Get-EnvValue $file 'COMPOSE_PROFILES') -split ',' | Where-Object { $_ })
    if ($profiles -notcontains 'openbao') { Set-EnvValue $file 'COMPOSE_PROFILES' ((@($profiles) + 'openbao') -join ',') }
    Set-EnvValue $file 'OPENBAO_SEAL_DIR' ($SealDir -replace '\\', '/')
  }

  # 3. the container and the initialisation
  docker compose -p $Project --profile openbao up -d openbao
  if ($LASTEXITCODE -ne 0) { throw "docker compose up openbao: код $LASTEXITCODE" }
  $container = (docker compose -p $Project --profile openbao ps -q openbao).Trim()
  if (-not $container) { throw 'контейнер openbao не запущено' }

  function Invoke-Bao([string[]] $Arguments, [string] $Token = '', [switch] $AllowFail) {
    $envArgs = @('-e', 'BAO_ADDR=http://127.0.0.1:8200')
    if ($Token) { $envArgs += @('-e', "BAO_TOKEN=$Token") }
    $output = & docker exec @envArgs $container bao @Arguments 2>&1
    $code = $LASTEXITCODE
    if ($code -ne 0 -and -not $AllowFail) { throw "bao $($Arguments[0..1] -join ' '): код $code $($output | Select-Object -First 3)" }
    return [pscustomobject]@{ Code = $code; Text = ($output | Out-String) }
  }

  $status = $null
  for ($i = 0; $i -lt 30; $i++) {
    $answer = Invoke-Bao @('status', '-format=json') -AllowFail
    if ($answer.Code -in 0, 2) { $status = $answer.Text | ConvertFrom-Json; break }
    Start-Sleep -Seconds 2
  }
  if (-not $status) { throw 'OpenBao не відповідає (docker logs aftertime-openbao-1)' }

  $initFile = Join-Path $sealPath 'init.json'
  if (-not $status.initialized) {
    $init = (Invoke-Bao @('operator', 'init', '-recovery-shares=1', '-recovery-threshold=1', '-format=json')).Text | ConvertFrom-Json
    [System.IO.File]::WriteAllText($initFile, (@{
      root_token = $init.root_token; recovery_key = @($init.recovery_keys_b64)[0]
      created = (Get-Date).ToString('s'); note = 'Aftertime OpenBao: перенесіть у менеджер паролів і видаліть файл'
    } | ConvertTo-Json), $utf8)
    Write-Host "ініціалізовано; кореневий токен і ключ відновлення: $initFile"
    for ($i = 0; $i -lt 30; $i++) {
      if ((Invoke-Bao @('status') -AllowFail).Code -eq 0) { break }
      Start-Sleep -Seconds 1
    }
  }
  if (-not $RootToken -and (Test-Path -LiteralPath $initFile)) {
    $RootToken = ([System.IO.File]::ReadAllText($initFile, $utf8) | ConvertFrom-Json).root_token
  }
  if (-not $RootToken) { throw "Потрібен кореневий токен: -RootToken (файлу $initFile немає)" }

  # 4. KV, policy, AppRole
  $mounts = (Invoke-Bao @('secrets', 'list', '-format=json') -Token $RootToken).Text | ConvertFrom-Json
  if (-not ($mounts.PSObject.Properties.Name -contains 'aftertime/')) {
    Invoke-Bao @('secrets', 'enable', '-path=aftertime', 'kv-v2') -Token $RootToken | Out-Null
    Write-Host 'KV v2 aftertime/ увімкнено'
  }
  $policy = @'
path "aftertime/data/secrets/*"     { capabilities = ["create", "read", "update", "delete"] }
path "aftertime/metadata/secrets/*" { capabilities = ["read", "list"] }
path "aftertime/config"             { capabilities = ["read"] }
'@
  $policyTemp = "/tmp/aftertime-api.hcl"
  $policy | docker exec -i $container sh -c "cat > $policyTemp"
  Invoke-Bao @('policy', 'write', 'aftertime-api', $policyTemp) -Token $RootToken | Out-Null
  $auths = (Invoke-Bao @('auth', 'list', '-format=json') -Token $RootToken).Text | ConvertFrom-Json
  if (-not ($auths.PSObject.Properties.Name -contains 'approle/')) {
    Invoke-Bao @('auth', 'enable', 'approle') -Token $RootToken | Out-Null
  }
  Invoke-Bao @('write', 'auth/approle/role/aftertime-api', 'token_policies=aftertime-api', 'token_ttl=1h',
               'token_max_ttl=4h', 'secret_id_ttl=0') -Token $RootToken | Out-Null
  $roleId = ((Invoke-Bao @('read', '-format=json', 'auth/approle/role/aftertime-api/role-id') -Token $RootToken).Text | ConvertFrom-Json).data.role_id
  $haveSecret = Get-EnvValue $files[0] 'OPENBAO_SECRET_ID'
  if (-not $haveSecret -or (Get-EnvValue $files[0] 'OPENBAO_ROLE_ID') -ne $roleId) {
    $haveSecret = ((Invoke-Bao @('write', '-format=json', '-f', 'auth/approle/role/aftertime-api/secret-id') -Token $RootToken).Text | ConvertFrom-Json).data.secret_id
    Write-Host 'AppRole aftertime-api: новий secret_id'
  }
  foreach ($file in $files) {
    Set-EnvValue $file 'OPENBAO_ROLE_ID' $roleId
    Set-EnvValue $file 'OPENBAO_SECRET_ID' $haveSecret
  }
  Write-Host "OPENBAO_ROLE_ID / OPENBAO_SECRET_ID записано: $($files -join ', ')"

  # 5. the API on OpenBao
  if ($Activate) {
    foreach ($file in $files) { Set-EnvValue $file 'AFTERTIME_SECRET_STORE' 'openbao' }
    docker compose -p $Project up -d --no-deps api worker
    if ($LASTEXITCODE -ne 0) { throw "docker compose up api worker: код $LASTEXITCODE" }
    Write-Host 'AFTERTIME_SECRET_STORE=openbao; перенести секрети: docker exec aftertime-api-1 python -m app.secret_store migrate --to openbao (план), потім з --apply'
  }
  Write-Host 'OPENBAO_READY'
} finally {
  Pop-Location
}
