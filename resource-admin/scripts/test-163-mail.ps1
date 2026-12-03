$ErrorActionPreference = 'Stop'
$mailbox = (Read-Host '163 sender (name@163.com)').Trim()
if ($mailbox -notmatch '^[^\s@]+@163\.com$') { throw 'Use the full @163.com mailbox address.' }
$credential = Read-Host '163 SMTP authorization code' -AsSecureString
if (!$credential.Length) { throw 'The SMTP authorization code is required.' }
$previousCredential = [Environment]::GetEnvironmentVariable('PIXBUDDY_SMTP_PASSWORD', 'Process')
$previousMailbox = [Environment]::GetEnvironmentVariable('PIXBUDDY_SMTP_USER', 'Process')
$resourceAdmin = Split-Path -Parent $PSScriptRoot
Push-Location $resourceAdmin
try {
    $env:PIXBUDDY_SMTP_USER = $mailbox
    $env:PIXBUDDY_SMTP_PASSWORD = [System.Net.NetworkCredential]::new('', $credential).Password
    node --import tsx scripts/test-163-mail.mjs
    if ($LASTEXITCODE -ne 0) { throw 'PixBuddy could not verify a message through 163 SMTP.' }
} finally {
    [Environment]::SetEnvironmentVariable('PIXBUDDY_SMTP_PASSWORD', $previousCredential, 'Process')
    [Environment]::SetEnvironmentVariable('PIXBUDDY_SMTP_USER', $previousMailbox, 'Process')
    $credential.Dispose()
    Pop-Location
}
