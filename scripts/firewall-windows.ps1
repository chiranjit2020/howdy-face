# Opens the LAN prototype's ports to devices on your local subnet only (Private network profile).
# Run in an Administrator PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\firewall-windows.ps1          # add rules
#   powershell -ExecutionPolicy Bypass -File scripts\firewall-windows.ps1 -Remove  # remove them
param([switch]$Remove)

$group = "Howdy Face LAN prototype"

if ($Remove) {
  Get-NetFirewallRule -Group $group -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  Write-Host "Removed firewall rules in group '$group'."
  exit 0
}

Get-NetFirewallRule -Group $group -ErrorAction SilentlyContinue | Remove-NetFirewallRule

$common = @{ Group = $group; Direction = "Inbound"; Action = "Allow"; Profile = "Private"; RemoteAddress = "LocalSubnet" }
New-NetFirewallRule @common -DisplayName "Howdy Face - web (HTTPS 3443)" -Protocol TCP -LocalPort 3443 | Out-Null
New-NetFirewallRule @common -DisplayName "Howdy Face - media (UDP 51000-51200)" -Protocol UDP -LocalPort "51000-51200" | Out-Null
New-NetFirewallRule @common -DisplayName "Howdy Face - media fallback (TCP 7881)" -Protocol TCP -LocalPort 7881 | Out-Null

Write-Host "Added inbound rules (Private profile, local subnet only): TCP 3443, UDP 51000-51200, TCP 7881."
