$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../tools/g14-z-listener-gate.ps1')
$script:passed=0
function Assert {param($Value) if(!$Value){throw 'ASSERTION_FAILED'}}
function Case {param($Name,[scriptblock]$Body) & $Body; $script:passed++; Write-Output "PASS $Name"}
function Row {param($Address='127.0.0.1',$PidValue=42,$PortValue=12345) [PSCustomObject]@{LocalAddress=$Address;OwningProcess=$PidValue;LocalPort=$PortValue}}
function Check {param($Rows=@((Row)),$Ready=$true,$QueryOK=$true,$Current=$true,$Elapsed=10,$PortValue=12345)
    Test-G14ZListenerBinding -Port $PortValue -OwnedPid 42 -OwnerCurrent $Current -StartupReady $Ready -QuerySucceeded $QueryOK -Rows $Rows -ElapsedMs $Elapsed
}
Case 'owned IPv4 loopback' { $r=Check;Assert ($r.Qualified -and $r.Code -ceq 'QUALIFIED') }
Case 'IPv6 loopback canonical and full representation' {
    foreach($a in @('::1','0:0:0:0:0:0:0:1')){$r=Check @((Row $a));Assert $r.Qualified}
}
Case 'missing listener' {$r=Check -Rows @();Assert (!$r.Qualified -and $r.Code -ceq 'LISTENER_NOT_FOUND')}
Case 'startup not ready and deadline' {
    foreach($r in @((Check -Ready $false),(Check -Elapsed 10001),(Check -Elapsed -1))){Assert (!$r.Qualified -and $r.Code -ceq 'STARTUP_NOT_READY')}
    Assert (Check -Elapsed 10000).Qualified
}
Case 'wrong owner' {$r=Check @((Row '127.0.0.1' 43));Assert (!$r.Qualified -and $r.Code -ceq 'PROCESS_OWNERSHIP_MISMATCH')}
Case 'unknown child or stale original ownership' {
    $child=Row '127.0.0.1' 43;$child|Add-Member ParentProcessId 42
    Assert ((Check @($child)).Code -ceq 'PROCESS_OWNERSHIP_MISMATCH')
    Assert ((Check -Current $false).Code -ceq 'PROCESS_OWNERSHIP_MISMATCH')
}
Case 'external wildcard mapped and noncanonical IPv4 rejected' {
    foreach($a in @('0.0.0.0','::','192.0.2.1','::ffff:127.0.0.1','127.1','127.0.0.2')){
        $r=Check @((Row $a));Assert (!$r.Qualified -and $r.Code -ceq 'ADDRESS_MISMATCH')
    }
}
Case 'query exception separate from empty' {
    $s=Get-G14ZListenerSnapshot -Port 12345 -Query {param($p) throw 'SECRET_QUERY_EXCEPTION'}
    $r=Check -Rows $s.Rows -QueryOK $s.QuerySucceeded;Assert ($r.Code -ceq 'METADATA_QUERY_FAILED')
    $s=Get-G14ZListenerSnapshot -Port 12345 -Query {param($p) @()}
    Assert ((Check -Rows $s.Rows -QueryOK $s.QuerySucceeded).Code -ceq 'LISTENER_NOT_FOUND')
}
Case 'multiple exact port rows ambiguous' {
    foreach($rows in @(@((Row),(Row '::1')),@((Row),(Row '127.0.0.1' 43)))){
        $r=Check $rows;Assert (!$r.Qualified -and $r.Code -ceq 'AMBIGUOUS_BINDING' -and $r.CandidateCount -eq 2)
    }
}
Case 'dynamic port mismatch never guessed' {
    $r=Check @((Row '127.0.0.1' 42 12346));Assert ($r.Code -ceq 'LISTENER_NOT_FOUND')
    Assert ((Check -PortValue 0).Code -ceq 'AMBIGUOUS_BINDING')
}
Case 'malformed metadata' {
    foreach($row in @([PSCustomObject]@{LocalPort=12345},(Row 'INVALID'),(Row '127.0.0.1' 42 1.2),(Row '127.0.0.1' '42'))){
        Assert ((Check @($row)).Code -ceq 'METADATA_QUERY_FAILED')
    }
}
Case 'injected query receives exact requested port once' {
    $script:queries=0
    $s=Get-G14ZListenerSnapshot -Port 12345 -Query {param($p) $script:queries++;Assert ($p -eq 12345);Row}
    Assert ($script:queries -eq 1 -and $s.QuerySucceeded);Assert (Check $s.Rows).Qualified
}
Case 'fixed privacy output and exception whitelist' {
    $row=Row;$row|Add-Member CommandLine 'SECRET_COMMAND';$row|Add-Member Token 'SECRET_TOKEN'
    $r=Check @($row);$json=$r|ConvertTo-Json
    Assert ($json -notmatch 'SECRET|12345|127\.0|CommandLine|Token|OwningProcess')
    Assert (@($r.Keys).Count -eq 4)
    Assert ((Get-G14ZGateFailureCode 'SECRET_ERROR') -ceq 'AMBIGUOUS_BINDING')
}
Case 'runner wiring and teardown ownership retained; no runner execution' {
    $source=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../tools/g14-z-controlled.ps1') -Raw
    Assert ($source.Contains('$receipt.listenerGate=$gate'))
    Assert (!$source.Contains('SilentlyContinue'))
    Assert ($source.Contains('$finalSnapshot.QuerySucceeded -and $finalSnapshot.Rows.Count -eq 0'))
    Assert ($source.Contains('$owned.StartTime.ToUniversalTime().ToString(''o'') -eq $started'))
    Assert ($source.Contains('$owned.CloseMainWindow()'))
    Assert ($source.Contains('$watch.Elapsed.TotalSeconds -lt 10'))
}
Write-Output "TESTS: $script:passed/14 PASS"
