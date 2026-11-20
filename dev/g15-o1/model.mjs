// Pure DEV protocol model. No Product imports, browser calls, timers or transport.
// `truth` and `historyRevision` are assertion oracles, NEVER guard inputs.
export class OperationModel {
  constructor({ strictHistory = false, activeCapability = false } = {}) {
    this.state = 'DORMANT'; this.retired = false; this.reason = 'NONE';
    this.strictHistory = strictHistory;
    this.activeCapability = activeCapability; // hypothetical primitive, not Chrome API
    this.truth = { active: true, document: 1, worker: true };
    this.native = { target: 'TOP', player: 1, video: 1, child: 1, mode: 'LIVE', ready: true,
      ad: false, seeking: false, visible: true };
    this.identity = null; this.binding = null; this.port = false; this.portSpent = false;
    this.historyRevision = 0; this.electionRevision = null;
    this.count = { owner: 0, permit: 0, extract: 0, read: 0, accepted: 0, batch: 0, enqueue: 0, launch: 0 };
    this.effects = []; this.waiting = false; this.response = null;
    this.locks = new Set(); this.log = [];
  }
  navigate(target) { this.native.target = target; this.historyRevision++; return this; }
  retire(reason = 'OBSERVED_INVALIDITY') {
    this.retired = true; this.state = 'RETIRED'; this.reason = reason;
    this.port = false; return this;
  }
  pagehide() { return this.retire('PAGEHIDE'); }
  disconnect() { return this.retire('DISCONNECT'); }
  loseWorker({ notify = false } = {}) {
    this.truth.worker = false;
    if (notify) this.disconnect();
    return this;
  }
  replaceDocument() { this.truth.document = 2; this.truth.active = false; return this; }
  discover() {
    if (this.retired || this.portSpent || !['A', 'B'].includes(this.native.target)) return false;
    this.portSpent = true; this.port = true; this.state = 'CORROBORATING'; return true;
  }
  corroborate({ valid = true, active = true, document = 1, target = this.native.target } = {}) {
    if (this.retired || !this.port || this.identity) return false;
    // Stands for a browser-authenticated candidate, not an active lifecycle lease.
    if (!valid || !active || document !== 1 || !['A', 'B'].includes(target)) {
      this.retire('BROWSER_IDENTITY_DENIED'); return false;
    }
    this.identity = Object.freeze({ document, target, activeAtSample: active });
    return true;
  }
  guard(hook = null) {
    if (this.retired || !this.identity || !this.port) return false;
    if (hook) hook(this); // all callback-capable preparation before final reads
    if (this.retired || !this.port) return false;
    const n = this.native;
    const expected = this.binding || { target: this.identity.target,
      player: n.player, video: n.video, child: n.child, mode: n.mode };
    if (Object.keys(expected).some(k => n[k] !== expected[k]) || !['LIVE', 'REPLAY'].includes(n.mode)) {
      this.retire('NATIVE_BINDING_DENIED'); return false;
    }
    if (this.strictHistory && this.binding) {
      // No complete history primitive exists in this controller: refuse use.
      this.retire('HISTORY_UNKNOWN'); return false;
    }
    // This branch models the ALTERNATIVE missing primitive, never the candidate.
    if (this.activeCapability && (!this.truth.active || this.truth.document !== 1)) {
      this.retire('BROWSER_ACTIVE_CAPABILITY_DENIED'); return false;
    }
    return true;
  }
  record(kind) {
    const now = { ...this.native };
    const current = !this.retired && this.truth.active && this.truth.document === 1 &&
      !!this.binding && Object.keys(this.binding).every(k => now[k] === this.binding[k]);
    const history = this.electionRevision === this.historyRevision;
    // Only model fields reach the receipt; no real identities/data are used.
    this.effects.push({ kind, operationSafe: current, historySafe: history,
      workerAlive: this.truth.worker });
  }
  elect({ prepare = null, factory = null } = {}) {
    if (this.count.owner || this.locks.has('OWNER')) return false;
    this.locks.add('OWNER'); // fence before callback-capable preparation
    if (!this.guard(prepare)) return false;
    this.binding = Object.freeze(Object.fromEntries(['target', 'player', 'video', 'child', 'mode']
      .map(k => [k, this.native[k]])));
    this.electionRevision = this.historyRevision; // oracle only
    this.count.owner = 1; this.state = 'ELECTED'; this.record('OWNER');
    if (factory) factory(this); // factory may synchronously retire original bridge
    if (!this.guard()) return false; // keep spent Owner; never roll back claim
    return true;
  }
  operation(kind, { prepare = null, unsafeGap = null, nativeHook = null } = {}) {
    const stages = ['permit', 'extract', 'read', 'batch', 'enqueue', 'launch'];
    if (!stages.includes(kind) || this.locks.has(kind) || !this.count.owner) return false;
    this.locks.add(kind);
    if (!this.guard(prepare)) return false;
    const mediaEligible = this.native.ready && !this.native.ad && !this.native.seeking && this.native.visible;
    if (kind === 'permit' && !mediaEligible) { this.state = 'BOOTSTRAP_WAIT'; this.locks.delete(kind); return false; }
    if (kind !== 'permit' && !mediaEligible) { this.retire('MEDIA_INVALID'); return false; }
    if (kind === 'extract' && this.count.permit !== 1) return false;
    if (kind === 'read' && this.state !== 'ACTIVE') return false;
    if (kind === 'batch' && (!this.response || this.count.accepted !== 1)) return false;
    if (kind === 'enqueue' && this.count.batch !== 1) return false;
    if (kind === 'enqueue' && !this.response.nonempty) return false;
    if (kind === 'launch' && this.count.enqueue !== 1) return false;
    // These explicit fault injections test forbidden guard->effect gaps and
    // replaceable call targets. They do NOT claim Product has such a gap.
    if (unsafeGap) unsafeGap(this);
    if (nativeHook) nativeHook(this);
    this.count[kind]++; this.record(kind.toUpperCase());
    if (!this.guard()) return false; // compensation cannot unsend an invalid READ
    return true;
  }
  ready() { this.native.ready = true; if (!this.retired && this.state === 'BOOTSTRAP_WAIT') this.state = 'ELECTED'; }
  bootstrapAccept(hook = null) {
    if (this.count.extract !== 1 || !this.guard(hook)) return false;
    this.state = 'ACTIVE'; return true;
  }
  acceptResponse({ nonempty = true, hook = null } = {}) {
    if (this.count.read !== 1 || this.count.accepted || !this.guard(hook)) return false;
    this.response = Object.freeze({ nonempty }); this.count.accepted = 1; this.record('RESPONSE');
    return true;
  }
  verdict() {
    return { A: this.effects.every(e => e.historySafe), B: this.effects.every(e => e.operationSafe),
      noDuplicate: Object.values(this.count).every(n => n <= 1), retired: this.retired };
  }
}
export function elected(options = {}) {
  const m = new OperationModel(options); m.navigate('A'); m.discover(); m.corroborate(); m.elect(); return m;
}
export function active(options = {}) {
  const m = elected(options); m.operation('permit'); m.operation('extract'); m.bootstrapAccept(); return m;
}
