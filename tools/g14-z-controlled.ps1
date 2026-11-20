$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'g14-z-listener-gate.ps1')
$root=if($env:LIVEFLOW_G14_ROOT){[IO.Path]::GetFullPath($env:LIVEFLOW_G14_ROOT)}else{[IO.Path]::GetFullPath((Join-Path (Get-Location) '..\LiveFlow-Edge-G14Y'))}
$prefix=Join-Path (Get-Location) '.playwright-mcp/g14-z-20261106-'
$stage='PREFLIGHT';$owned=$null;$node=$null;$port=$null;$started=$null
$receipt=@{launches=0;status='BLOCKED';cleanup='CLEANUP_UNCONFIRMED';browserOperations='OWNED_BLANK_TARGET_TRANSPORT_ONLY'}
$watch=[Diagnostics.Stopwatch]::StartNew()
function EdgeMetadata { @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" -OperationTimeoutSec 3) }
try {
    if(Test-Path -LiteralPath ($prefix+'run.json')){throw 'RECEIPT_EXISTS'}
    $configPath=Join-Path $root 'launcher.json'
    $config=Get-Content -LiteralPath $configPath -Raw|ConvertFrom-Json
    $current=[Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl=Get-Acl -LiteralPath $root
    if(!$acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $current.Value){throw 'ROOT_ACL'}
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.IdentityReference.Value -ne $current.Value -or $rule.AccessControlType -ne 'Allow'){throw 'ROOT_ACL'}
    }
    if((Get-FileHash -LiteralPath $configPath).Hash.ToLower() -ne '609a2b8e7ce8cbfa88e18846f46118c9e8d5bdf7e4f0b16dec8c0e2b04bedbf0'){throw 'CONFIG_HASH'}
    if((Get-FileHash -LiteralPath $config.executable).Hash.ToLower() -ne $config.executableSHA256){throw 'BINARY_HASH'}
    if($config.userDataRoot -ne $root -or $config.profileDirectory -ne 'Profile 1'){throw 'ROOT_CONFIG'}
    $before=EdgeMetadata
    if(@($before|Where-Object {!$_.CommandLine -or $_.CommandLine.Contains($root)}).Count){throw 'PROCESS_CONFLICT'}
    if(Test-Path -LiteralPath (Join-Path $root 'DevToolsActivePort')){throw 'ENDPOINT_PREEXISTS'}
    $receipt.beforeEdgeIdentities=@($before|ForEach-Object {@{pid=$_.ProcessId;created=$_.CreationDate.ToUniversalTime().ToString('o')}})
    $stage='STARTUP'
    # Added flags: disable-background-mode enables graceful endpoint teardown;
    # about:blank avoids a default new-tab navigation. Neither bypasses security.
    $args=@("--user-data-dir=$root",'--profile-directory="Profile 1"','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--disable-sync','--no-first-run','--disable-background-mode','about:blank')
    $owned=Start-Process -FilePath $config.executable -ArgumentList $args -WindowStyle Hidden -PassThru
    $receipt.launches=1;$started=$owned.StartTime.ToUniversalTime().ToString('o');$receipt.ownedPid=$owned.Id;$receipt.ownedStarted=$started
    $portFile=Join-Path $root 'DevToolsActivePort'
    while(!(Test-Path -LiteralPath $portFile) -and $watch.Elapsed.TotalSeconds -lt 10 -and !$owned.HasExited){Start-Sleep -Milliseconds 100}
    if($owned.HasExited -or !(Test-Path -LiteralPath $portFile)){$receipt.failureCode='STARTUP_NOT_READY';throw 'STARTUP_NOT_READY'}
    $meta=@(EdgeMetadata|Where-Object {$_.ProcessId -eq $owned.Id})
    if($meta.Count -ne 1 -or $meta[0].ExecutablePath -ne $config.executable -or !$meta[0].CommandLine.Contains($root) -or !$meta[0].CommandLine.Contains('--profile-directory="Profile 1"')){$receipt.failureCode='PROCESS_OWNERSHIP_MISMATCH';throw 'OWNED_PROCESS_BINDING'}
    $owner=Invoke-CimMethod -InputObject $meta[0] -MethodName GetOwnerSid
    if($owner.Sid -ne $current.Value){$receipt.failureCode='PROCESS_OWNERSHIP_MISMATCH';throw 'OWNED_PROCESS_USER'}
    $receipt.rootProcessBinding=$true
    $lines=[IO.File]::ReadAllLines($portFile)
    if($lines.Count -ne 2 -or $lines[0] -notmatch '^\d{1,5}$' -or $lines[1] -notmatch '^/devtools/browser/[A-Za-z0-9-]{1,128}$'){throw 'ENDPOINT_METADATA'}
    $port=[int]$lines[0];if($port -lt 1 -or $port -gt 65535){throw 'PORT_INVALID'}
    $stage='LOOPBACK_BINDING'
    # Exact Edge-written port only; preserve query failure vs empty vs wrong owner.
    # Approved Z6 readiness samples only; original strict gate on every query.
    $samplingWatch=[Diagnostics.Stopwatch]::StartNew()
    $sampling=Invoke-G14ZReadinessSampling -Now {$samplingWatch.ElapsedMilliseconds} -Delay {param($ms) Start-Sleep -Milliseconds $ms} -Sample {
        param($elapsed)
        $currentOwner=(!$owned.HasExited) -and $owned.StartTime.ToUniversalTime().ToString('o') -eq $started
        if(!$currentOwner){return @{Code='PROCESS_OWNERSHIP_MISMATCH';Qualified=$false;CandidateCount=0}}
        $snapshot=Get-G14ZListenerSnapshot -Port $port
        Test-G14ZListenerBinding -Port $port -OwnedPid ([int]$owned.Id) -OwnerCurrent $currentOwner -StartupReady $true -QuerySucceeded $snapshot.QuerySucceeded -Rows $snapshot.Rows -ElapsedMs $elapsed
    }
    $receipt.sampling=$sampling
    $gate=$sampling
    $receipt.listenerGate=$gate
    if(!$gate.Qualified){$receipt.failureCode=$gate.Code;throw $gate.Code}
    $receipt.loopbackOnly=$true;$receipt.dynamicPort=$true
    $proof=@{approved=$true;root=$root;profile='Profile 1';processId=$owned.Id;processStarted=$started;port=$port;loopbackOnly=$true;endpointOwnerVerified=$true;environmentSHA256=$config.executableSHA256}
    # Environment binding fingerprint is exact inert launch configuration hash.
    $proof.environmentSHA256=(Get-FileHash -LiteralPath $configPath).Hash.ToLower()
    [IO.File]::WriteAllText(($prefix+'host-binding.json'),($proof|ConvertTo-Json))
    $stage='CDP_TRANSPORT'
    $nodePath=(Get-Command node -CommandType Application).Source
    $node=Start-Process -FilePath $nodePath -ArgumentList @('tools/g14-z-connect.mjs',($prefix+'host-binding.json'),($prefix+'transport.json')) -WindowStyle Hidden -PassThru
    if(!$node.WaitForExit(12000)){ $node.Kill();throw 'OWNED_HELPER_TIMEOUT' }
    $receipt.transportExit=$node.ExitCode
    if(!(Test-Path -LiteralPath ($prefix+'transport.json'))){throw 'TRANSPORT_RECEIPT_MISSING'}
    $transport=Get-Content -LiteralPath ($prefix+'transport.json') -Raw|ConvertFrom-Json
    $receipt.transport=$transport
    if(!$transport.connection -or !$transport.correlatedACK -or !$transport.detach -or !$transport.close -or !$transport.listeners){throw 'TRANSPORT_UNCONFIRMED'}
    $receipt.status='PASS'
} catch {
    $receipt.failedStage=$stage
    if($stage -eq 'LOOPBACK_BINDING'){
        $receipt.failureCode=Get-G14ZGateFailureCode $receipt.failureCode
    }
    $receipt.status='BLOCKED'
} finally {
    $stage='OWNED_TEARDOWN'
    if($null -ne $owned){
        try {
            if(!$owned.HasExited){
                $meta=@(EdgeMetadata|Where-Object {$_.ProcessId -eq $owned.Id})
                if($meta.Count -eq 1 -and $meta[0].CommandLine.Contains($root) -and $owned.StartTime.ToUniversalTime().ToString('o') -eq $started){
                    $owned.Refresh();$receipt.gracefulCloseRequested=$owned.CloseMainWindow()
                    $receipt.processTerminated=$owned.WaitForExit(8000)
                } else {$receipt.processTerminated=$false;$receipt.ownershipAmbiguous=$true}
            } else {$receipt.processTerminated=$true}
            # Query failure is never proof of endpoint closure; all owners checked.
            $finalSnapshot=Get-G14ZListenerSnapshot -Port $port
            $receipt.endpointClosed=($finalSnapshot.QuerySucceeded -and $finalSnapshot.Rows.Count -eq 0)
            # Snapshot identities only: never export command lines, titles or URLs.
            $after=EdgeMetadata
            $receipt.unrelatedEdgeUnchanged=(@($before|Where-Object {$p=$_;!@($after|Where-Object {$_.ProcessId -eq $p.ProcessId -and $_.CreationDate -eq $p.CreationDate}).Count}).Count -eq 0)
            $receipt.noDedicatedProcessRemaining=(@($after|Where-Object {$_.CommandLine -and $_.CommandLine.Contains($root)}).Count -eq 0)
            if($receipt.processTerminated -and $receipt.endpointClosed -and $receipt.noDedicatedProcessRemaining -and $receipt.unrelatedEdgeUnchanged){$receipt.cleanup='CONFIRMED'}
        } catch {$receipt.cleanup='CLEANUP_UNCONFIRMED'}
    } else {$receipt.cleanup='NOT_STARTED'}
    if($receipt.cleanup -ne 'CONFIRMED' -and $receipt.launches -gt 0){$receipt.status='BLOCKED'}
    $receipt.elapsedSeconds=[Math]::Round($watch.Elapsed.TotalSeconds,2)
    $out=$prefix+'run.json'
    if(!(Test-Path -LiteralPath $out)){[IO.File]::WriteAllText($out,($receipt|ConvertTo-Json -Depth 12))}
    [PSCustomObject]$receipt|Select-Object status,launches,failedStage,loopbackOnly,transportExit,processTerminated,endpointClosed,unrelatedEdgeUnchanged,noDedicatedProcessRemaining,cleanup,elapsedSeconds|ConvertTo-Json
}
if($receipt.status -ne 'PASS'){exit 1}
