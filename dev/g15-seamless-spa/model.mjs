// DEV DESIGN MODEL ONLY. No Product imports, browser APIs, timers, I/O or requests.
// Ground truth is a test oracle, deliberately unavailable to the controller.
export class SpaModel {
  constructor({ strict = false, target = 'TOP' } = {}) {
    this.strict = strict;
    this.truth = { target, active: true, document: 1, revision: 0 };
    this.local = { target, document: 1, retired: false };
    this.state = 'DORMANT_TOP';
    this.port = 0; this.owner = 0; this.permit = 0; this.extract = 0;
    this.read = 0; this.workerAlive = true; this.connected = false;
    this.browser = null; this.elected = null; this.pending = false;
    this.eventRevision = 0; this.reason = 'NONE'; this.trace = [];
  }
  retire(reason) {
    this.state = 'RETIRED'; this.local.retired = true; this.reason = reason;
    this.pending = false; this.connected = false;
  }
  step(type, value = {}) {
    // Environment changes can occur even when no notification is delivered.
    if (type === 'SPA') {
      this.truth.target = value.target; this.truth.revision++;
      this.local.target = value.target; // native getter sees current URL, not history
    } else if (type === 'REPLACE') {
      this.truth.document++; this.truth.active = false;
    } else if (type === 'INACTIVE') this.truth.active = false;
    else if (type === 'WORKER_LOSS') { this.workerAlive = false; }
    else if (type === 'PAGEHIDE' || type === 'DISCONNECT') this.retire(type);
    else if (this.state !== 'RETIRED') {
      switch (type) {
        case 'DISCOVER':
          if (!this.port && ['WATCH_A', 'WATCH_B'].includes(this.local.target)) {
            this.state = 'WATCH_CANDIDATE';
            this.port = 1; this.connected = true;
            this.state = 'BROWSER_CORROBORATING';
          }
          break;
        case 'FRAME_SAMPLE':
          if (this.state === 'BROWSER_CORROBORATING' && !this.pending) {
            this.pending = true;
            // API snapshot captures a moment, not a future lease.
            this.browser = { ...this.truth, valid: value.valid !== false,
              workerAlive: this.workerAlive };
          }
          break;
        case 'HISTORY_DELIVERED':
          this.eventRevision++;
          if (this.port) this.retire('OBSERVED_NAVIGATION');
          break;
        case 'LIFECYCLE_DELIVERED': this.retire('OBSERVED_LIFECYCLE'); break;
        case 'GRANT_DELIVERED': {
          if (!this.pending || this.owner) break;
          this.pending = false;
          const b = this.browser;
          if (!b?.valid || !b.active || !b.workerAlive || !this.connected ||
              b.document !== this.local.document || b.target !== this.local.target ||
              !['WATCH_A', 'WATCH_B'].includes(b.target) || value.nativeKnown === false)
            this.retire('CORROBORATION_DENIED');
          else if (this.strict) this.retire('CONTINUITY_UNPROVEN');
          else {
            // Proposed local synchronous claim: no await between local validation
            // and one-shot claim. This alone cannot make browser evidence fresh.
            this.oracleClaimRevision = this.truth.revision; // oracle only, never admission input
            this.owner = 1; this.elected = { target: b.target, document: b.document,
              revision: b.revision }; this.state = 'ELECTED';
          }
          break;
        }
        case 'MEDIA_WAIT':
          if (this.owner && !this.permit) this.state = 'BOOTSTRAP_WAIT';
          else if (this.owner) this.retire('POSTPERMIT_MEDIA_INVALID');
          break;
        case 'MEDIA_READY':
          if (this.owner && !this.permit) this.state = 'ELECTED';
          break;
        case 'CONSUME':
          if (this.state === 'ELECTED' && !this.permit) {
            this.permit = 1; this.extract = 1;
          }
          break;
        case 'BOOTSTRAP_ACCEPT':
          if (this.state === 'ELECTED' && this.permit) this.state = 'ACTIVE';
          break;
        case 'READ':
          if (this.state === 'ACTIVE' && !this.read) this.read = 1;
          break;
        default: this.retire('UNKNOWN_INPUT');
      }
    }
    this.trace.push({ event: type, state: this.state, owner: this.owner,
      permit: this.permit, extract: this.extract, read: this.read });
    return this;
  }
  violations() {
    const out = [];
    if (this.owner > 1 || this.port > 1 || this.permit > 1 || this.extract > 1) out.push('BUDGET');
    if (this.elected && this.state !== 'RETIRED') {
      if (!this.truth.active || this.truth.document !== this.elected.document) out.push('LIFECYCLE');
      if (this.truth.target !== this.elected.target) out.push('CURRENT_TARGET');
      if (this.truth.revision !== this.oracleClaimRevision) out.push('POSTBIND_REVISION');
      if (!this.workerAlive) out.push('WORKER_LOSS_UNOBSERVED');
    }
    return out;
  }
}
export function candidate(options) {
  return new SpaModel(options).step('DISCOVER').step('FRAME_SAMPLE');
}
