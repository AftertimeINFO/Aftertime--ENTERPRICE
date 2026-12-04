<#
.SYNOPSIS
  Aftertime 1.106.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): Windows Firewall rules for a host that opens Aftertime to the
  network. Run by a person as administrator; without -Apply it only prints the plan.

.DESCRIPTION
  Docker Desktop publishes ports through its own process (com.docker.backend / wslrelay), so a port of a container
  may be reachable from the network although nothing on Windows seems to listen on it. These rules block, for the
  addresses of the network, the ports that must stay on this computer (and the network of Hyper-V for the agent of the
  VM): the API directly (8000) and any other port you pass in -Ports. The entrance of Aftertime (8083) is not touched.

  A block rule wins over every allow rule of Windows Firewall. Allowed remain: this computer itself and the networks in
  -AllowFrom (default: the private range of Hyper-V / WSL, 172.16.0.0/12).

.EXAMPLE
  .\firewall-aftertime.ps1                       # plan only
  .\firewall-aftertime.ps1 -Apply                # create the rules (administrator)
  .\firewall-aftertime.ps1 -Ports 8000,3100 -Apply
  .\firewall-aftertime.ps1 -Remove               # remove the rules of this script
#>
[CmdletBinding()]
param(
    [int[]]$Ports = @(8000),
    [string[]]$AllowFrom = @('172.16.0.0/12'),
    [switch]$Apply,
    [switch]$Remove
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$prefix = 'Aftertime security'

function ConvertTo-Number([string]$ip) { $b = ([System.Net.IPAddress]::Parse($ip)).GetAddressBytes(); [uint32]$b[0] -shl 24 -bor [uint32]$b[1] -shl 16 -bor [uint32]$b[2] -shl 8 -bor [uint32]$b[3] }
function ConvertTo-Ip([uint32]$n) { '{0}.{1}.{2}.{3}' -f (($n -shr 24) -band 255), (($n -shr 16) -band 255), (($n -shr 8) -band 255), ($n -band 255) }

# the complement of AllowFrom (and of 127.0.0.0/8) as address ranges - Windows Firewall has no "all but"
$allowed = @('127.0.0.0/8') + $AllowFrom | ForEach-Object {
    $net, $bits = $_ -split '/'
    $start = (ConvertTo-Number $net) -band ([uint32]::MaxValue -shl (32 - [int]$bits))
    [pscustomobject]@{ Start = [uint32]$start; End = [uint32]($start + [math]::Pow(2, 32 - [int]$bits) - 1) }
} | Sort-Object Start
$ranges = @(); [uint64]$next = 0
foreach ($range in $allowed) {
    if ($range.Start -gt $next) { $ranges += '{0}-{1}' -f (ConvertTo-Ip ([uint32]$next)), (ConvertTo-Ip ([uint32]($range.Start - 1))) }
    if ([uint64]$range.End + 1 -gt $next) { $next = [uint64]$range.End + 1 }
}
if ($next -le [uint32]::MaxValue) { $ranges += '{0}-255.255.255.255' -f (ConvertTo-Ip ([uint32]$next)) }

if ($Remove) {
    Get-NetFirewallRule -DisplayName "$prefix*" -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    Write-Output "Правила «$prefix*» прибрано"
    return
}
foreach ($port in $Ports) {
    $name = "$prefix - block TCP $port from network"
    Write-Output ("{0}: блокувати вхідні TCP {1} з {2}" -f ($(if ($Apply) { 'Створюю' } else { 'План' })), $port, ($ranges -join ', '))
    if ($Apply) {
        Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
        New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort $port -RemoteAddress $ranges -Action Block -Profile Any | Out-Null
    }
}
if (-not $Apply) { Write-Output 'Нічого не змінено. Застосувати: -Apply (від адміністратора). Перевірка з іншого комп''ютера: python tools/security-check.py --url http://<адреса>:8083' }
