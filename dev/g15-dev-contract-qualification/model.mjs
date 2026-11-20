// Pure contract simulator. Evidence objects are assumptions, NEVER browser authority.
export const evidence = (target, extra = {}) => ({ target, independent: true,
  browser: true, active: true, native: true, source: true, mode: 'LIVE', child: 1,
  historyKnown: true, zero: false, ...extra });
export class Contract {
  constructor() {
    this.generation = 1; this.valid = true; this.records = new Map();
    this.visited = new Set(); this.current = null; this.serial = 0;
    this.operation = null; this.starts = 0; this.unknown = 0; this.remote = 0;
  }
  reserve(e) {
    if (!this.valid || !Number.isSafeInteger(this.generation) || this.generation < 1 ||
        !Number.isSafeInteger(this.serial + 1)) return null;
    if (!e || !e.independent || !e.browser || !e.active || !e.native || !e.source ||
        !e.historyKnown || e.zero || !['LIVE', 'REPLAY'].includes(e.mode) || e.child !== 1)
      return null;
    if (this.current?.target === e.target || this.visited.has(e.target) || this.operation ||
        (this.current && !this.current.retired)) return null;
    // ASSUMPTION: durable atomic reservation. No actual storage implementation here.
    const r = { id: ++this.serial, gen: this.generation, target: e.target,
      retired: false, connected: false, bootstrap: false, grants: new Set(), mode: e.mode };
    this.records.set(r.id, r); this.visited.add(e.target); this.current = r; return r;
  }
  usable(r) { return this.valid && r === this.current && !r.retired && r.gen === this.generation; }
  connect(r) { if (!this.usable(r) || r.connected) return false; r.connected = true; return true; }
  bootstrap(r) { if (!this.usable(r) || !r.connected || r.bootstrap) return false; r.bootstrap = true; return true; }
  read(r, grant, now, due) {
    if (!this.usable(r) || !r.bootstrap || this.operation || r.grants.has(grant) || now < due) return null;
    r.grants.add(grant); // consume before modeled emission, no actual request
    const op = { r, retired: false, transport: false, headers: false, abort: false,
      flightCleared: false, sourceExit: false, callbacksExit: false, cleanupExit: false,
      presentationExit: false, finalExit: false, unknown: false };
    this.operation = op; this.starts++; this.remote++; return op;
  }
  retire(r) { r.retired = true; if (this.operation?.r === r) this.operation.retired = true; }
  abort(op) { op.abort = true; if (!op.unknown) { op.unknown = true; this.unknown++; } }
  exit(op) {
    if (this.operation !== op || !['sourceExit','callbacksExit','cleanupExit','presentationExit','finalExit'].every(k => op[k])) return false;
    this.operation = null; return true; // never decrements remote or UNKNOWN
  }
  commit(op) { return this.operation === op && !op.retired && this.usable(op.r); }
  cleanup(op) { return this.operation === op; }
  crash() { this.valid = false; if (this.operation) this.abort(this.operation); }
  compact() { return false; } // absent all-source stale-message retirement proof
}
export function quiesce(m, op) {
  for (const k of ['sourceExit','callbacksExit','cleanupExit','presentationExit','finalExit']) op[k] = true;
  return m.exit(op);
}
export function ready(m, target, extra) {
  const r = m.reserve(evidence(target, extra)); if (!r) return null;
  m.connect(r); m.bootstrap(r); return r;
}
