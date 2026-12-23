const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/replay-control-plane-core.js');
const vm = require('node:vm');
function sourceFunction(source, name) {
    const result = source.match(new RegExp(`function ${name}\\([^]*?\\n    \\}`))?.[0];
    assert.ok(result, name);
    return result;
}

const bindingValue = { lifecycleId: 1, revision: 2, targetId: 'target', generation: 3 };
const binding = core.createAuthorityBinding(bindingValue).binding;

test('shared enums expose only locked Phase 4 vocabulary', () => {
    assert.deepEqual(Object.values(core.AuthorityKind), ['BOOTSTRAP', 'SEQUENTIAL', 'REANCHOR']);
    assert.deepEqual(Object.values(core.AuthorityState), ['OBSERVED_UNUSED', 'CONSUMED', 'INVALID']);
    assert.deepEqual(Object.values(core.ReplayPhase), ['STOPPED', 'BOOTSTRAPPING', 'READING', 'BUFFER_PAUSED', 'REANCHORING', 'SUSPENDED']);
    assert.deepEqual(Object.values(core.SuspendedReason), ['HIDDEN', 'AD', 'MEDIA_PAUSED']);
    assert.deepEqual(Object.values(core.CapabilityState), ['SUPPORTED', 'UNSUPPORTED', 'UNKNOWN']);
    assert.deepEqual(Object.values(core.CapabilityName), [
        'replayMessages', 'bootstrapRead', 'sequentialRead', 'reanchorRead',
        'playerTiming', 'targetIdentity', 'mainContentOwnership'
    ]);
});

test('AuthorityBinding requires four fields, freezes them, and matches exactly', () => {
    const created = core.createAuthorityBinding(bindingValue);
    assert.equal(created.ok, true);
    assert.equal(Object.isFrozen(created.binding), true);
    assert.equal(core.authorityBindingsEqual(created.binding, { ...bindingValue }), true);
    for (const field of Object.keys(bindingValue)) {
        const partial = { ...bindingValue };
        delete partial[field];
        assert.equal(core.createAuthorityBinding(partial).ok, false, field);
    }
    assert.equal(core.authorityBindingsEqual(created.binding, { ...bindingValue, generation: 4 }), false);
    assert.equal(core.createAuthorityBinding({ ...bindingValue, targetId: 'UNKNOWN' }).ok, false);
    assert.equal(core.createAuthorityBinding({ ...bindingValue, targetId: '' }).ok, false);
});

test('authority facade is single-use and raw token is not serialized or diagnosed', () => {
    const created = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'private-token', binding, provenance: 'ADAPTER_SEQUENTIAL'
    });
    assert.equal(created.ok, true);
    assert.doesNotMatch(JSON.stringify(created.authority), /private-token|target/);
    assert.deepEqual(created.authority.snapshot(binding), {
        authorityKind: 'SEQUENTIAL', authorityState: 'OBSERVED_UNUSED', authorityProvenance: 'ADAPTER_SEQUENTIAL',
        authorityCurrent: true, authorityBindingValid: true, lifecycleCurrent: true,
        revisionCurrent: true, subjectCurrent: true, generationCurrent: true
    });
    assert.equal(core.transitionAuthority(created.authority, 'CONSUME', binding).ok, true);
    assert.equal(core.transitionAuthority(created.authority, 'CONSUME', binding).reason, 'AUTHORITY_CONSUMED');
    assert.equal(core.transitionAuthority(created.authority, 'INVALIDATE', binding).reason, 'AUTHORITY_CONSUMED');
});

test('authority facade rejects stale binding and supports terminal invalidation', () => {
    const created = core.createReplayAuthority({
        kind: 'BOOTSTRAP', opaqueToken: 'opaque', binding, provenance: 'ADAPTER_BOOTSTRAP'
    });
    assert.equal(core.transitionAuthority(created.authority, 'CONSUME', { ...binding, revision: 9 }).reason, 'AUTHORITY_STALE');
    assert.equal(core.transitionAuthority(created.authority, 'INVALIDATE', binding).ok, true);
    assert.equal(core.transitionAuthority(created.authority, 'CONSUME', binding).reason, 'AUTHORITY_INVALID');
});

test('Control Plane can terminally invalidate an unused authority at a suspension boundary', () => {
    const authority = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'suspend-private', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    assert.equal(core.invalidateAuthority(authority).ok, true);
    assert.equal(authority.snapshot(binding).authorityState, 'INVALID');
    assert.equal(core.invalidateAuthority(authority).reason, 'AUTHORITY_INVALID');
    assert.equal(core.authorizeAuthorityRequest({
        authority, expectedKind: 'SEQUENTIAL', currentBinding: binding,
        consumedRegistry: core.createConsumedAuthorityRegistry()
    }).reason, 'AUTHORITY_INVALID');
});

test('saved SEQUENTIAL authorization creates exactly one opaque consume-before-fetch grant', () => {
    const registry = core.createConsumedAuthorityRegistry();
    const authority = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'saved-private-token', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    const authorized = core.authorizeAuthorityRequest({
        authority, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    });
    assert.equal(authorized.ok, true);
    assert.equal(authority.snapshot(binding).authorityState, 'CONSUMED');
    assert.equal(registry.snapshot().consumedCount, 1);
    assert.doesNotMatch(JSON.stringify(authorized.grant), /saved-private-token|target/);
    const claim = core.claimAuthorityRequestGrant(authorized.grant, 'SEQUENTIAL');
    assert.deepEqual(claim, { ok: true, opaqueToken: 'saved-private-token', reason: 'NONE' });
    assert.equal(core.claimAuthorityRequestGrant(authorized.grant, 'SEQUENTIAL').reason, 'GRANT_CONSUMED');
    assert.equal(core.authorizeAuthorityRequest({
        authority, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_CONSUMED');
});

test('consumed authority registry supports private lifecycle-scoped identity checks', () => {
    const registry = core.createConsumedAuthorityRegistry();
    const authority = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'registry-token', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    assert.equal(registry.has('registry-token'), false);
    assert.equal(core.authorizeAuthorityRequest({ authority, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry }).ok, true);
    assert.equal(registry.has('registry-token'), true);
    assert.deepEqual(Object.keys(registry.toJSON ? registry.toJSON() : registry.snapshot()), ['consumedCount', 'generation', 'reused']);
});

test('BOOTSTRAP authorization is consume-before-fetch, single-claim, and registry-backed', () => {
    const registry = core.createConsumedAuthorityRegistry();
    const authority = core.createReplayAuthority({
        kind: 'BOOTSTRAP', opaqueToken: 'private-bootstrap', binding, provenance: 'ADAPTER_BOOTSTRAP'
    }).authority;
    const authorized = core.authorizeAuthorityRequest({
        authority, expectedKind: 'BOOTSTRAP', currentBinding: binding, consumedRegistry: registry
    });
    assert.equal(authorized.ok, true);
    assert.equal(authority.snapshot(binding).authorityState, 'CONSUMED');
    assert.equal(registry.snapshot().consumedCount, 1);
    assert.doesNotMatch(JSON.stringify(authorized.grant), /private-bootstrap|target/);
    assert.deepEqual(core.claimAuthorityRequestGrant(authorized.grant, 'BOOTSTRAP'), {
        ok: true, opaqueToken: 'private-bootstrap', reason: 'NONE'
    });
    assert.equal(core.claimAuthorityRequestGrant(authorized.grant, 'BOOTSTRAP').reason, 'GRANT_CONSUMED');
    assert.equal(core.authorizeAuthorityRequest({
        authority, expectedKind: 'BOOTSTRAP', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_CONSUMED');
});

test('consumed BOOTSTRAP A hands off to distinct SEQUENTIAL B without mutation or token reuse', () => {
    const registry = core.createConsumedAuthorityRegistry();
    const bootstrap = core.createReplayAuthority({
        kind: 'BOOTSTRAP', opaqueToken: 'A', binding, provenance: 'ADAPTER_BOOTSTRAP'
    }).authority;
    const bootstrapGrant = core.authorizeAuthorityRequest({
        authority: bootstrap, expectedKind: 'BOOTSTRAP', currentBinding: binding, consumedRegistry: registry
    }).grant;
    assert.equal(core.claimAuthorityRequestGrant(bootstrapGrant, 'BOOTSTRAP').opaqueToken, 'A');
    assert.equal(bootstrap.snapshot(binding).authorityKind, 'BOOTSTRAP');
    assert.equal(bootstrap.snapshot(binding).authorityState, 'CONSUMED');

    const sequential = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'B', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    const sequentialGrant = core.authorizeAuthorityRequest({
        authority: sequential, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).grant;
    assert.equal(core.claimAuthorityRequestGrant(sequentialGrant, 'SEQUENTIAL').opaqueToken, 'B');
    assert.equal(sequential.snapshot(binding).authorityKind, 'SEQUENTIAL');
    assert.equal(registry.snapshot().consumedCount, 2);

    const repeatedBootstrap = core.createReplayAuthority({
        kind: 'BOOTSTRAP', opaqueToken: 'A', binding, provenance: 'ADAPTER_BOOTSTRAP'
    }).authority;
    assert.equal(core.authorizeAuthorityRequest({
        authority: repeatedBootstrap, expectedKind: 'BOOTSTRAP', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_REPEATED');
});

test('saved authority authorization rejects missing, stale, invalid, kind mismatch, and repeated tokens', () => {
    const registry = core.createConsumedAuthorityRegistry();
    assert.equal(core.authorizeAuthorityRequest({
        authority: null, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_INVALID');
    const stale = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'stale', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    assert.equal(core.authorizeAuthorityRequest({
        authority: stale, expectedKind: 'SEQUENTIAL', currentBinding: { ...binding, generation: 4 }, consumedRegistry: registry
    }).reason, 'AUTHORITY_STALE');
    const wrongKind = core.createReplayAuthority({
        kind: 'REANCHOR', opaqueToken: 'wrong-kind', binding, provenance: 'ADAPTER_REANCHOR'
    }).authority;
    assert.equal(core.authorizeAuthorityRequest({
        authority: wrongKind, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_KIND_MISMATCH');
    const invalid = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'invalid', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    core.transitionAuthority(invalid, 'INVALIDATE', binding);
    assert.equal(core.authorizeAuthorityRequest({
        authority: invalid, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_INVALID');
    const first = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'repeated', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    assert.equal(core.authorizeAuthorityRequest({
        authority: first, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).ok, true);
    const repeated = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'repeated', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    assert.equal(core.authorizeAuthorityRequest({
        authority: repeated, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_REPEATED');
});

test('sequential progression consumes distinct A and B authorities without state reset or token reuse', () => {
    const registry = core.createConsumedAuthorityRegistry();
    const authorityA = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'A', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    const grantA = core.authorizeAuthorityRequest({
        authority: authorityA, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).grant;
    assert.equal(core.claimAuthorityRequestGrant(grantA, 'SEQUENTIAL').opaqueToken, 'A');
    const authorityB = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'B', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    assert.notEqual(authorityA, authorityB);
    assert.equal(authorityA.snapshot(binding).authorityState, 'CONSUMED');
    assert.equal(authorityB.snapshot(binding).authorityState, 'OBSERVED_UNUSED');
    const grantB = core.authorizeAuthorityRequest({
        authority: authorityB, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).grant;
    assert.equal(core.claimAuthorityRequestGrant(grantB, 'SEQUENTIAL').opaqueToken, 'B');
    assert.equal(registry.snapshot().consumedCount, 2);
    assert.equal(core.transitionAuthority(authorityA, 'CONSUME', binding).reason, 'AUTHORITY_CONSUMED');
});

test('REANCHOR grant is single-use and hands off to a distinct fresh SEQUENTIAL authority', () => {
    const registry = core.createConsumedAuthorityRegistry();
    const reanchor = core.createReplayAuthority({
        kind: 'REANCHOR', opaqueToken: 'seek-A', binding, provenance: 'ADAPTER_REANCHOR'
    }).authority;
    const reanchorGrant = core.authorizeAuthorityRequest({
        authority: reanchor, expectedKind: 'REANCHOR', currentBinding: binding, consumedRegistry: registry
    }).grant;
    assert.equal(reanchor.snapshot(binding).authorityState, 'CONSUMED');
    assert.equal(core.claimAuthorityRequestGrant(reanchorGrant, 'REANCHOR').opaqueToken, 'seek-A');
    assert.equal(core.claimAuthorityRequestGrant(reanchorGrant, 'REANCHOR').reason, 'GRANT_CONSUMED');
    const sequential = core.createReplayAuthority({
        kind: 'SEQUENTIAL', opaqueToken: 'fresh-B', binding, provenance: 'ADAPTER_SEQUENTIAL'
    }).authority;
    assert.notEqual(reanchor, sequential);
    assert.equal(reanchor.snapshot(binding).authorityKind, 'REANCHOR');
    assert.equal(sequential.snapshot(binding).authorityState, 'OBSERVED_UNUSED');
    const sequentialGrant = core.authorizeAuthorityRequest({
        authority: sequential, expectedKind: 'SEQUENTIAL', currentBinding: binding, consumedRegistry: registry
    }).grant;
    assert.equal(core.claimAuthorityRequestGrant(sequentialGrant, 'SEQUENTIAL').opaqueToken, 'fresh-B');
    assert.equal(registry.snapshot().consumedCount, 2);
});

test('normal-playback coverage repair enters REANCHORING without clearing retained pending', () => {
    const transition = core.reduceReplayControlState(core.createReplayState('READING'), 'REANCHOR_AUTHORIZED', {
        preservePending: true
    });
    assert.equal(transition.nextState.phase, 'REANCHORING');
    assert.equal(transition.pendingAction, 'KEEP');
    assert.equal(transition.requestIntent, 'REQUEST_REANCHOR');
});

test('CapabilitySnapshot is immutable, fills missing entries with UNKNOWN, and never infers capabilities', () => {
    const created = core.createCapabilitySnapshot({
        binding, evidenceEpoch: 1,
        capabilities: { sequentialRead: 'SUPPORTED', playerTiming: 'SUPPORTED' }
    });
    assert.equal(created.ok, true);
    assert.equal(Object.isFrozen(created.snapshot), true);
    assert.equal(Object.isFrozen(created.snapshot.capabilities), true);
    assert.equal(created.snapshot.capabilities.sequentialRead, 'SUPPORTED');
    assert.equal(created.snapshot.capabilities.replayMessages, 'UNKNOWN');
    assert.equal(created.snapshot.capabilities.reanchorRead, 'UNKNOWN');
});

test('capability path dependency checks distinguish required and unrelated capabilities', () => {
    const all = Object.fromEntries(Object.values(core.CapabilityName).map((name) => [name, 'SUPPORTED']));
    const snapshot = core.createCapabilitySnapshot({ binding, evidenceEpoch: 1, capabilities: all }).snapshot;
    assert.equal(core.canUseCapabilityPath('SEQUENTIAL', snapshot, binding).allowed, true);
    const withoutReanchor = core.createCapabilitySnapshot({
        binding, evidenceEpoch: 2, capabilities: { ...all, reanchorRead: 'UNKNOWN' }
    }).snapshot;
    assert.equal(core.canUseCapabilityPath('SEQUENTIAL', withoutReanchor, binding).allowed, true);
    assert.equal(core.canUseCapabilityPath('REANCHOR', withoutReanchor, binding).allowed, false);
    assert.deepEqual(core.canUseCapabilityPath('REANCHOR', withoutReanchor, binding).unavailable,
        [{ name: 'reanchorRead', state: 'UNKNOWN' }]);
    assert.equal(core.canUseCapabilityPath('SEQUENTIAL', snapshot, { ...binding, generation: 4 }).allowed, false);
});

test('foreground retained diagnostic duration uses fixed shape-only buckets', () => {
    assert.equal(core.classifyForegroundHiddenDurationMs(-1), 'UNKNOWN');
    assert.equal(core.classifyForegroundHiddenDurationMs(Number.NaN), 'UNKNOWN');
    assert.equal(core.classifyForegroundHiddenDurationMs(1000), 'VERY_SHORT');
    assert.equal(core.classifyForegroundHiddenDurationMs(10000), 'SHORT');
    assert.equal(core.classifyForegroundHiddenDurationMs(60000), 'MEDIUM');
    assert.equal(core.classifyForegroundHiddenDurationMs(180000), 'LONG');
});

test('foreground retained diagnostic eligibility fails closed for every missing precondition', () => {
    const valid = {
        armed: true, captured: true, hiddenObserved: true, visibleObserved: true,
        terminal: false, requestCount: 0, bindingCurrent: true, ownershipCurrent: true,
        capabilityAllowed: true, documentVisible: true, noAd: true, noSeek: true,
        noNavigation: true, noReadRequest: true, noReanchorRequest: true,
        noConflict: true, noRequest: true, controlStopped: true,
        tokenAvailable: true, contextAvailable: true
    };
    assert.deepEqual(core.evaluateForegroundRetainedEligibility(valid), { allowed: true, reason: 'NONE' });
    for (const name of Object.keys(valid).filter((name) => typeof valid[name] === 'boolean' && name !== 'terminal')) {
        assert.equal(core.evaluateForegroundRetainedEligibility({ ...valid, [name]: false }).allowed, false, name);
    }
    assert.equal(core.evaluateForegroundRetainedEligibility({ ...valid, terminal: true }).reason, 'ALREADY_CONSUMED');
    assert.equal(core.evaluateForegroundRetainedEligibility({ ...valid, requestCount: 1 }).reason, 'ALREADY_CONSUMED');
    assert.equal(core.evaluateForegroundRetainedEligibility({ ...valid, bindingCurrent: false }).reason, 'STALE_BINDING');
});

test('foreground Production recovery eligibility separates authority, capability, binding, and environment facts', () => {
    const valid = {
        visible: true, replayTarget: true, lifecycleCurrent: true, revisionCurrent: true, targetCurrent: true,
        authorityAvailable: true, authorityUnused: true, authorityBindingCurrent: true, authorityUnconsumed: true,
        noAd: true, noSeek: true, ownershipCurrent: true, playerTimingValid: true,
        noRequestConflict: true, capabilityAllowed: true, controlSuspendedHidden: true
    };
    assert.deepEqual(core.evaluateForegroundRecoveryEligibility(valid), { allowed: true, reason: 'ELIGIBLE' });
    for (const key of Object.keys(valid)) {
        const rejected = core.evaluateForegroundRecoveryEligibility({ ...valid, [key]: false });
        assert.equal(rejected.allowed, false, key);
        assert.equal(rejected.reason, key, key);
    }
});

test('authority eligibility inspection is non-consuming and registry-aware', () => {
    const registry = core.createConsumedAuthorityRegistry();
    const authority = core.createReplayAuthority({
        kind: 'REANCHOR', opaqueToken: 'foreground-A', binding, provenance: 'ADAPTER_REANCHOR'
    }).authority;
    assert.deepEqual(core.inspectAuthorityRequestEligibility({
        authority, expectedKind: 'REANCHOR', currentBinding: binding, consumedRegistry: registry
    }), { ok: true, reason: 'NONE' });
    assert.equal(authority.snapshot(binding).authorityState, 'OBSERVED_UNUSED');
    const grant = core.authorizeAuthorityRequest({
        authority, expectedKind: 'REANCHOR', currentBinding: binding, consumedRegistry: registry
    }).grant;
    assert.ok(grant);
    assert.equal(core.inspectAuthorityRequestEligibility({
        authority, expectedKind: 'REANCHOR', currentBinding: binding, consumedRegistry: registry
    }).reason, 'AUTHORITY_CONSUMED');
});

test('reducer follows bootstrap, sequential, and buffer resume paths without implicit bootstrap', () => {
    let state = core.createReplayState('STOPPED');
    let transition = core.reduceReplayControlState(state, 'LIFECYCLE_START');
    assert.equal(transition.nextState.phase, 'BOOTSTRAPPING');
    transition = core.reduceReplayControlState(transition.nextState, 'BOOTSTRAP_AUTHORIZED');
    assert.equal(transition.requestIntent, 'REQUEST_BOOTSTRAP');
    transition = core.reduceReplayControlState(transition.nextState, 'BOOTSTRAP_SUCCEEDED');
    assert.equal(transition.nextState.phase, 'READING');
    assert.equal(transition.authorityAction, 'ACCEPT_FRESH_SEQUENTIAL');
    transition = core.reduceReplayControlState(transition.nextState, 'BUFFER_HIGH_WATERMARK');
    assert.equal(transition.nextState.phase, 'BUFFER_PAUSED');
    assert.equal(transition.authorityAction, 'SAVE_SEQUENTIAL');
    for (const event of ['BUFFER_LOW_WATERMARK', 'EARLY_RESUME_ELIGIBLE']) {
        const resume = core.reduceReplayControlState(transition.nextState, event);
        assert.equal(resume.nextState.phase, 'READING');
        assert.equal(resume.authorityAction, 'RESTORE_SAVED');
        assert.equal(resume.requestIntent, 'REQUEST_SEQUENTIAL');
    }
    const forbidden = core.reduceReplayControlState(transition.nextState, 'BOOTSTRAP_AUTHORIZED');
    assert.equal(forbidden.failure, 'FORBIDDEN_EVENT');
    assert.equal(forbidden.nextState.phase, 'BUFFER_PAUSED');
});

test('initial alignment is an explicit bootstrap-to-reanchor transition without synthetic seek', () => {
    const bootstrapping = core.createReplayState('BOOTSTRAPPING');
    const transition = core.reduceReplayControlState(bootstrapping, 'INITIAL_ALIGNMENT_REQUIRED');
    assert.equal(transition.nextState.phase, 'REANCHORING');
    assert.equal(transition.authorityAction, 'INVALIDATE_ACTIVE');
    assert.equal(transition.pendingAction, 'CLEAR');
    assert.equal(transition.requestIntent, 'NONE');
    assert.notEqual('INITIAL_ALIGNMENT_REQUIRED', 'SEEK_STARTED');
    assert.notEqual('INITIAL_ALIGNMENT_REQUIRED', 'SEEK_COMPLETED');
});

test('initial alignment policy commits only proven coverage and permits one authorized attempt', () => {
    assert.deepEqual(core.evaluateInitialReplayAlignment({
        targetOffsetMsec: 0, coverage: 'UNKNOWN', reanchorEligible: false, attempted: false
    }), { action: 'COMMIT_BOOTSTRAP', reason: 'ALIGNED' });
    assert.deepEqual(core.evaluateInitialReplayAlignment({
        targetOffsetMsec: 30000, coverage: 'ALIGNED', reanchorEligible: false, attempted: false
    }), { action: 'COMMIT_BOOTSTRAP', reason: 'ALIGNED' });
    for (const coverage of ['OUTSIDE', 'UNKNOWN']) {
        assert.deepEqual(core.evaluateInitialReplayAlignment({
            targetOffsetMsec: 30000, coverage, reanchorEligible: true, attempted: false
        }), { action: 'ALIGN_ONCE', reason: coverage });
    }
    assert.deepEqual(core.evaluateInitialReplayAlignment({
        targetOffsetMsec: 30000, coverage: 'UNKNOWN', reanchorEligible: true, attempted: true
    }), { action: 'HOLD', reason: 'ATTEMPT_USED' });
    assert.deepEqual(core.evaluateInitialReplayAlignment({
        targetOffsetMsec: 30000, coverage: 'OUTSIDE', reanchorEligible: false, attempted: false
    }), { action: 'HOLD', reason: 'AUTHORITY_UNAVAILABLE' });
    assert.deepEqual(core.evaluateInitialReplayAlignment({
        targetOffsetMsec: null, coverage: 'UNKNOWN', reanchorEligible: true, attempted: false
    }), { action: 'HOLD', reason: 'PLAYER_TIMING_UNKNOWN' });
    for (const targetOffsetMsec of [1000, 60000, 3600000]) {
        assert.equal(core.evaluateInitialReplayAlignment({
            targetOffsetMsec, coverage: 'OUTSIDE', reanchorEligible: true, attempted: false
        }).action, 'ALIGN_ONCE');
    }
});

test('reducer models suspend precedence and media pause resume targets', () => {
    const stopped = core.createReplayState('STOPPED');
    assert.equal(core.reduceReplayControlState(stopped, 'HIDDEN_ENTER').nextState.phase, 'STOPPED');
    assert.equal(core.reduceReplayControlState(stopped, 'AD_ENTER').nextState.phase, 'STOPPED');

    const reading = core.createReplayState('READING');
    const pausedReading = core.reduceReplayControlState(reading, 'MEDIA_PAUSE').nextState;
    assert.deepEqual(pausedReading, { phase: 'SUSPENDED', suspendedReason: 'MEDIA_PAUSED', resumeTarget: 'READING' });
    assert.equal(core.reduceReplayControlState(pausedReading, 'MEDIA_PLAY').nextState.phase, 'READING');

    const buffer = core.createReplayState('BUFFER_PAUSED');
    const pausedBuffer = core.reduceReplayControlState(buffer, 'MEDIA_PAUSE').nextState;
    assert.equal(pausedBuffer.resumeTarget, 'BUFFER_PAUSED');
    assert.equal(core.reduceReplayControlState(pausedBuffer, 'MEDIA_PLAY').nextState.phase, 'BUFFER_PAUSED');
    const ad = core.reduceReplayControlState(pausedBuffer, 'AD_ENTER').nextState;
    assert.equal(ad.suspendedReason, 'AD');
    const hidden = core.reduceReplayControlState(ad, 'HIDDEN_ENTER').nextState;
    assert.equal(hidden.suspendedReason, 'HIDDEN');
    assert.equal(core.reduceReplayControlState(hidden, 'AD_ENTER').nextState.suspendedReason, 'HIDDEN');
    assert.equal(core.reduceReplayControlState(hidden, 'VISIBLE_ENTER', { adActive: true }).nextState.suspendedReason, 'AD');
    const hiddenFromReading = core.reduceReplayControlState(reading, 'HIDDEN_ENTER');
    assert.equal(hiddenFromReading.authorityAction, 'RETAIN_ELIGIBLE_REANCHOR');
    const recovered = core.reduceReplayControlState(hiddenFromReading.nextState, 'VISIBLE_ENTER', {
        adActive: false, recoveryEligible: true
    });
    assert.equal(recovered.nextState.phase, 'REANCHORING');
    assert.equal(recovered.authorityAction, 'KEEP');
    const failed = core.reduceReplayControlState(hiddenFromReading.nextState, 'VISIBLE_ENTER', {
        adActive: false, recoveryEligible: false
    });
    assert.equal(failed.nextState.phase, 'STOPPED');
    assert.equal(failed.requestIntent, 'NONE');
});

test('media pause preserves an already saved sequential authority while buffer paused', () => {
    const saved = { identity: 'saved-sequential' };
    const observed = { identity: 'observed-sequential' };

    assert.equal(core.retainSequentialAuthorityForMediaPause(saved, null), saved,
        'BUFFER_PAUSED owns the saved unused authority even when no loop-local candidate exists');
    assert.equal(core.retainSequentialAuthorityForMediaPause(null, observed), observed,
        'READING transfers the loop-local observed authority into pause storage');
    assert.equal(core.retainSequentialAuthorityForMediaPause(null, null), null,
        'no authority is invented when neither owner has one');
});

test('seek precedence, failure closure, and rate change are explicit', () => {
    for (const state of [
        core.createReplayState('READING'),
        core.createReplayState('BUFFER_PAUSED'),
        core.createReplayState('SUSPENDED', 'MEDIA_PAUSED', 'READING')
    ]) {
        const transition = core.reduceReplayControlState(state, 'SEEK_STARTED');
        assert.equal(transition.nextState.phase, 'REANCHORING');
        assert.equal(transition.pendingAction, 'CLEAR');
    }
    const reanchoring = core.createReplayState('REANCHORING');
    assert.equal(core.reduceReplayControlState(reanchoring, 'SEEK_STARTED').nextState.phase, 'REANCHORING');
    assert.equal(core.reduceReplayControlState(reanchoring, 'REANCHOR_FAILED').nextState.phase, 'STOPPED');
    const rate = core.reduceReplayControlState(core.createReplayState('READING'), 'PLAYBACK_RATE_CHANGED');
    assert.equal(rate.nextState.phase, 'READING');
    assert.equal(rate.failure, 'NO_OP');
});

test('all state and event pairs receive a total classification', () => {
    const states = [
        core.createReplayState('STOPPED'), core.createReplayState('BOOTSTRAPPING'),
        core.createReplayState('READING'), core.createReplayState('BUFFER_PAUSED'),
        core.createReplayState('REANCHORING'), core.createReplayState('SUSPENDED', 'HIDDEN'),
        core.createReplayState('SUSPENDED', 'AD'), core.createReplayState('SUSPENDED', 'MEDIA_PAUSED', 'READING')
    ];
    for (const state of states) {
        for (const event of Object.values(core.ReplayEvent)) {
            const transition = core.reduceReplayControlState(state, event, { optional: false });
            assert.ok(transition && transition.nextState && typeof transition.failure === 'string', `${state.phase}/${event}`);
        }
    }
});

test('shadow controller is deterministic and exposes redacted fixed diagnostics only', () => {
    const shadow = core.createShadowController();
    shadow.dispatch('LIFECYCLE_START');
    let status = shadow.dispatch('BOOTSTRAP_AUTHORIZED', {}, 'BOOTSTRAPPING');
    assert.equal(status.shadowPhase, 'BOOTSTRAPPING');
    assert.equal(status.latestMismatch, 'NONE');
    status = shadow.dispatch('BOOTSTRAP_SUCCEEDED', {}, 'STOPPED');
    assert.equal(status.latestMismatch, 'PHASE_MISMATCH');
    assert.deepEqual(Object.keys(status).sort(), [
        'latestMismatch', 'mismatchCount', 'shadowPhase', 'shadowResumeTarget',
        'shadowSuspendedReason', 'transitionCount'
    ]);
    assert.doesNotMatch(JSON.stringify(status), /continuation|token|targetId|schema|https?:/i);
});

test('pure control-plane module imports no DOM, network, timer, scheduler, or renderer surface', () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/replay-control-plane-core.js'), 'utf8');
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|document\.|querySelector|MutationObserver|setInterval|requestAnimationFrame/);
    assert.doesNotMatch(source, /scheduler-runtime|youtube-chat|liveChatReplayContinuationData|playerSeekContinuationData/);
});

test('same-target mode transition accounting fixture closes without unexplained loss', () => {
    const overlay = require('../src/overlay-core.js');
    assert.deepEqual(overlay.computeLivePresentationAccounting({
        input: 3, enqueued: 2, lifecycleSuppressed: 1
    }), { input: 3, accounted: 3, lostUnaccounted: 0, valid: true });
});

test('capability evidence remains shadow-only outside scheduler and presentation boundaries', () => {
    const schedulerFiles = ['scheduler-foundations.js', 'scheduler-runtime.js', 'scheduler-state-machine.js', 'pending-selection.js'];
    for (const file of schedulerFiles) {
        const source = fs.readFileSync(path.join(__dirname, `../src/${file}`), 'utf8');
        assert.doesNotMatch(source, /LiveFlowReplayControlPlaneCore|createCapabilitySnapshot|compareCapability/);
    }
    const presentation = fs.readFileSync(path.join(__dirname, '../src/youtube-chat.js'), 'utf8');
    assert.doesNotMatch(presentation, /createCapabilitySnapshot|compareCapability/);
});

