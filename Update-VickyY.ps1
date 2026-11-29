$ErrorActionPreference = 'Stop'

$displayName = 'Vicky y'
$playerPath = [Uri]::EscapeDataString($displayName)
$apiBase = 'https://secure.runescape.com/m=adventurers-log/api/v1'
$playerDataUri = "$apiBase/playerData/${playerPath}?includeSkills=true&includeQuests=true"
$playerEventsUri = "$apiBase/playerEvents/$playerPath"
$requestOptions = @{
    UserAgent = 'RSHelper-VickyY/1.0'
    TimeoutSec = 20
    Headers = @{ Accept = 'application/json' }
}

$playerData = Invoke-RestMethod @requestOptions -Uri $playerDataUri
$playerEvents = Invoke-RestMethod @requestOptions -Uri $playerEventsUri

if ($playerData.error -or $playerEvents.error -or
    $playerData.name -ne 'Vicky_y' -or $playerEvents.name -ne 'Vicky_y' -or
    $null -eq $playerData.skills -or $null -eq $playerData.quests -or
    $null -eq $playerData.qp -or $null -eq $playerData.qp_max -or
    $playerEvents.events -isnot [array]) {
    throw 'Jagex returned unexpected data for Vicky_y. The previous snapshot was kept.'
}

$snapshot = [ordered]@{
    updatedAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
    source = [ordered]@{
        playerData = $playerDataUri
        playerEvents = $playerEventsUri
    }
    playerData = $playerData
    playerEvents = $playerEvents
}

$snapshotPath = Join-Path $PSScriptRoot 'vicky_y.json'
$tempPath = "$snapshotPath.$([Guid]::NewGuid().ToString('N')).tmp"
try {
    $json = $snapshot | ConvertTo-Json -Depth 30
    [IO.File]::WriteAllText($tempPath, $json + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    if ([IO.File]::Exists($snapshotPath)) {
        [IO.File]::Replace($tempPath, $snapshotPath, [System.Management.Automation.Language.NullString]::Value)
    } else {
        [IO.File]::Move($tempPath, $snapshotPath)
    }
} finally {
    [IO.File]::Delete($tempPath)
}

Write-Output "Updated $snapshotPath at $($snapshot.updatedAtUtc)"
