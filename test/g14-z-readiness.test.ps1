$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../tools/g14-z-listener-gate.ps1')
$script:passed=0
function Assert {param($v) if(!$v){throw 'ASSERT_FAILED'}}
function Case {param($name,[scriptblock]$body) & $body;$script:passed++;Write-Output "PASS $name"}
function Run {param($Codes,$Costs=@(),$SleepOvershoot=0)
    $script:clock=0;$script:calls=0;$script:seen=@()
    $now={$script:clock}
    $delay={param($ms) $script:clock+=$ms+$SleepOvershoot}
    $sample={param($elapsed) $script:seen+=$elapsed;$i=$script:calls;$script:calls++;if($i -lt $Costs.Count){$script:clock+=$Costs[$i]};$code=$Codes[[Math]::Min($i,$Codes.Count-1)];return @{Code=$code;Qualified=($code -ceq 'QUALIFIED');CandidateCount=if($code -ceq 'QUALIFIED'){1}else{0}}}
    Invoke-G14ZReadinessSampling -Sample $sample -Now $now -Delay $delay
}
Case 'listener appears: stop after genuine strict qualification' {
    $r=Run @('LISTENER_NOT_FOUND','STARTUP_NOT_READY','QUALIFIED')
    Assert ($r.Qualified -and $r.SampleCount -eq 3 -and ($script:seen -join ',') -ceq '0,1000,2000')
}
Case 'never appears: exactly approved schedule, no extra sample' {
    $r=Run @('LISTENER_NOT_FOUND');Assert (!$r.Qualified -and $r.Code -ceq 'LISTENER_NOT_FOUND' -and $r.SampleCount -eq 5)
    Assert (($script:seen -join ',') -ceq '0,1000,2000,4000,6000')
}
Case 'all security failures stop immediately' {
    foreach($code in @('ADDRESS_MISMATCH','PROCESS_OWNERSHIP_MISMATCH','METADATA_QUERY_FAILED','AMBIGUOUS_BINDING')){
        $r=Run @('LISTENER_NOT_FOUND',$code,'QUALIFIED');Assert (!$r.Qualified -and $r.Code -ceq $code -and $r.SampleCount -eq 2)
    }
}
Case 'multiple real gate candidates terminate sampling' {
    $script:clock=0;$script:calls=0
    $r=Invoke-G14ZReadinessSampling -Now {$script:clock} -Delay {param($ms) $script:clock+=$ms} -Sample {
        $script:calls++;Test-G14ZListenerBinding -Port 12345 -OwnedPid 42 -OwnerCurrent $true -StartupReady $true -QuerySucceeded $true -Rows @(
            [PSCustomObject]@{LocalPort=12345;OwningProcess=42;LocalAddress='127.0.0.1'},[PSCustomObject]@{LocalPort=12345;OwningProcess=42;LocalAddress='::1'})
    }
    Assert ($r.Code -ceq 'AMBIGUOUS_BINDING' -and $r.SampleCount -eq 1 -and $script:calls -eq 1)
}
Case 'deadline: reserve query budget, never qualify late or query again' {
    $r=Run @('LISTENER_NOT_FOUND','QUALIFIED') @(10001,0);Assert (!$r.Qualified -and $r.SampleCount -eq 1)
    $r=Run @('LISTENER_NOT_FOUND') @(2000,2000,2000,2000,2000);Assert (!$r.Qualified -and $r.SampleCount -eq 4 -and $script:clock -eq 8000)
    $r=Run @('LISTENER_NOT_FOUND','QUALIFIED') @() 10000;Assert (!$r.Qualified -and $r.SampleCount -eq 1)
}
Case 'exceptions/unknown values fail closed; no launch/socket capability' {
    $r=Invoke-G14ZReadinessSampling -Now {0} -Delay {} -Sample {throw 'SYNTHETIC_SECRET'}
    Assert ($r.Code -ceq 'METADATA_QUERY_FAILED' -and $r.SampleCount -eq 1)
    $r=Run @('UNKNOWN_SECRET');Assert ($r.Code -ceq 'AMBIGUOUS_BINDING' -and $r.SampleCount -eq 1)
    Assert (($r|ConvertTo-Json -Depth 5) -notmatch 'SECRET|LocalPort|OwningProcess|Address|ProcessId')
    $runner=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../tools/g14-z-controlled.ps1') -Raw
    Assert ([regex]::Matches($runner,'Start-Process -FilePath \$config.executable').Count -eq 1)
    Assert ([regex]::Matches($runner,'Start-Process -FilePath \$nodePath').Count -eq 1)
}
Write-Output "TESTS: $script:passed/6 PASS"
