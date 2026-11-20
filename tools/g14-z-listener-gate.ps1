# Pure classification plus an explicitly invoked, injectable OS metadata query.
# Dot-sourcing this file performs no query, browser action, socket or write.
function Get-G14ZListenerSnapshot {
    param([int]$Port, [scriptblock]$Query = {
        param($RequestedPort)
        Get-CimInstance -Namespace 'root/StandardCimv2' -ClassName MSFT_NetTCPConnection `
            -Filter "State = 2 AND LocalPort = $RequestedPort" -OperationTimeoutSec 2 -ErrorAction Stop
    })
    if($Port -lt 1 -or $Port -gt 65535){return @{QuerySucceeded=$false;Rows=@()}}
    try { $rows=@(& $Query $Port); return @{QuerySucceeded=$true;Rows=$rows} }
    catch { return @{QuerySucceeded=$false;Rows=@()} } # Never retain exception text.
}

function Test-G14ZListenerBinding {
    param($Port, $OwnedPid, [bool]$OwnerCurrent, [bool]$StartupReady,
        [bool]$QuerySucceeded, [object[]]$Rows=@(), [int]$ElapsedMs=0)
    # Only fixed enums and bounded counts/timing leave this function.
    $result=@{Code='AMBIGUOUS_BINDING';Qualified=$false;CandidateCount=0;ElapsedMs=[Math]::Min(10000,[Math]::Max(0,$ElapsedMs))}
    if(!$StartupReady -or $ElapsedMs -lt 0 -or $ElapsedMs -gt 10000){$result.Code='STARTUP_NOT_READY';return $result}
    if(!$OwnerCurrent -or $OwnedPid -isnot [int] -or $OwnedPid -lt 1){$result.Code='PROCESS_OWNERSHIP_MISMATCH';return $result}
    if($Port -isnot [int] -or $Port -lt 1 -or $Port -gt 65535){return $result}
    if(!$QuerySucceeded){$result.Code='METADATA_QUERY_FAILED';return $result}
    $candidates=@()
    foreach($row in $Rows){
        if($null -eq $row -or $null -eq $row.LocalPort -or $null -eq $row.OwningProcess -or $null -eq $row.LocalAddress){$result.Code='METADATA_QUERY_FAILED';return $result}
        try {
            if($row.LocalPort -isnot [ValueType] -or $row.OwningProcess -isnot [ValueType]){throw 'INVALID_METADATA'}
            $p=[int]$row.LocalPort;$pidValue=[long]$row.OwningProcess
            if($p -ne $row.LocalPort -or $pidValue -ne $row.OwningProcess){throw 'INVALID_METADATA'}
            if($p -lt 1 -or $p -gt 65535 -or $pidValue -lt 1 -or $pidValue -gt [int]::MaxValue){throw 'INVALID_METADATA'}
        } catch {$result.Code='METADATA_QUERY_FAILED';return $result}
        if($p -eq $Port){$candidates+=@{Pid=$pidValue;Address=$row.LocalAddress}}
    }
    $result.CandidateCount=[Math]::Min(2,$candidates.Count)
    if(!$candidates.Count){$result.Code='LISTENER_NOT_FOUND';return $result}
    if($candidates.Count -ne 1){return $result} # No arbitrary first-row selection.
    $candidate=$candidates[0]
    # No parent-PID/command-line-only inference of child ownership or PID reuse.
    # A child listener needs a separately reviewed process-family proof; deny now.
    if($candidate.Pid -ne $OwnedPid){$result.Code='PROCESS_OWNERSHIP_MISMATCH';return $result}
    $ip=$null
    if($candidate.Address -isnot [string] -or ![Net.IPAddress]::TryParse($candidate.Address,[ref]$ip)){$result.Code='METADATA_QUERY_FAILED';return $result}
    $v4=$candidate.Address -ceq '127.0.0.1' -and $ip.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork -and $ip.Equals([Net.IPAddress]::Loopback)
    $v6=$ip.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetworkV6 -and $ip.ScopeId -eq 0 -and $ip.Equals([Net.IPAddress]::IPv6Loopback)
    if(!$v4 -and !$v6){$result.Code='ADDRESS_MISMATCH';return $result}
    $result.Code='QUALIFIED';$result.Qualified=$true;return $result
}

function Get-G14ZGateFailureCode {
    param($Value)
    if($Value -is [string] -and $Value -cin @('LISTENER_NOT_FOUND','STARTUP_NOT_READY','ADDRESS_MISMATCH','PROCESS_OWNERSHIP_MISMATCH','METADATA_QUERY_FAILED','AMBIGUOUS_BINDING')){return $Value}
    return 'AMBIGUOUS_BINDING'
}

function Invoke-G14ZReadinessSampling {
    param([scriptblock]$Sample, [scriptblock]$Now, [scriptblock]$Delay)
    # No launch/socket capability. Caller supplies only the existing strict gate.
    # Reserve the query's bounded 2s before the hard 10s sampling deadline.
    $start=[long](& $Now);$samples=@();$final='LISTENER_NOT_FOUND';$qualified=$false
    foreach($due in @(0,1000,2000,4000,6000)){
        $elapsed=[long](& $Now)-$start
        if($elapsed -lt 0 -or $elapsed -ge 8000){break}
        if($elapsed -lt $due){& $Delay ([int]($due-$elapsed))|Out-Null}
        $elapsed=[long](& $Now)-$start
        if($elapsed -lt 0 -or $elapsed -ge 8000){break}
        try {$gate=& $Sample ([int]$elapsed)} catch {$gate=@{Code='METADATA_QUERY_FAILED';Qualified=$false;CandidateCount=0}}
        $finished=[long](& $Now)-$start
        $code=Get-G14ZGateFailureCode $gate.Code
        if($gate.Code -ceq 'QUALIFIED' -and $gate.Qualified -eq $true){$code='QUALIFIED'}
        if($finished -lt 0 -or $finished -gt 10000){
            if($code -in @('QUALIFIED','LISTENER_NOT_FOUND','STARTUP_NOT_READY')){$code='LISTENER_NOT_FOUND'}
        }
        $samples+=@{Code=$code;ElapsedMs=[Math]::Min(10000,[Math]::Max(0,$elapsed));CompletedMs=[Math]::Min(10000,[Math]::Max(0,$finished));CandidateCount=[Math]::Min(2,[Math]::Max(0,[int]$gate.CandidateCount))}
        $final=$code
        if($code -ceq 'QUALIFIED'){$qualified=$true;break}
        if($code -notin @('LISTENER_NOT_FOUND','STARTUP_NOT_READY')){break}
        if($finished -ge 8000){break}
    }
    if(!$qualified -and $final -in @('LISTENER_NOT_FOUND','STARTUP_NOT_READY')){$final='LISTENER_NOT_FOUND'}
    return @{Code=$final;Qualified=$qualified;SampleCount=$samples.Count;Samples=$samples}
}
