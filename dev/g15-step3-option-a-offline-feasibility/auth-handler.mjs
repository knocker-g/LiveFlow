// Standalone DEV contract implementation. No browser/Product imports or acquisition APIs.
const DOMAIN = 'DEV_PARENT_RECONCILIATION_V1';
export function exact(value, keys) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const own = Reflect.ownKeys(value);
  return own.length === keys.length && own.every(k => keys.includes(k) &&
    Object.hasOwn(Object.getOwnPropertyDescriptor(value, k), 'value'));
}
export function transcript(c, sender) {
  return JSON.stringify([DOMAIN, 1, c.session, c.parent, sender.id, sender.tabId,
    sender.frameId, sender.documentId, c.operation, c.incarnation, c.attempt, c.nonce]);
}
const initKeys = ['kind','version','session','parent','attempt'];
const proofKeys = [...initKeys,'incarnation','signature'];
const safe = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export function createAuthenticationHandler(deps, clock, mutation = '') {
  const names = ['validateSender','lookupEnrollment','readSpent','verify','respond'];
  if (!exact(deps, names) || names.some(k => typeof deps[k] !== 'function')) throw Error('DEPENDENCY_DENIED');
  // A finite memory model, NOT a durable replay ledger or real Worker.
  const pending = new Map(), seen = new Set();
  const result = (status = 'DENY', spend = 'UNKNOWN') => Object.freeze({
    kind:'RESULT', parentStatus:status, spendStatus:spend, authorizedNewEffect:false
  });
  async function handle(message, browserSender) {
    let reply = result();
    try {
      if (!message || !['INIT','PROOF'].includes(message.kind) ||
          !exact(message, message.kind === 'INIT' ? initKeys : proofKeys) ||
          message.version !== 1 || !['session','parent','attempt'].every(k => safe(message[k])) ||
          !deps.validateSender(browserSender)) return reply;
      const stamp = clock.current();
      const birth = await deps.lookupEnrollment(message.parent, browserSender);
      if (!birth || birth.session !== message.session || !clock.isCurrent(stamp)) return reply;
      const key = message.parent, episode = `${message.session}:${key}:${message.attempt}`;
      if (message.kind === 'INIT') {
        if (pending.has(key) || seen.has(episode)) return reply;
        const challenge = Object.freeze({kind:'CHALLENGE', version:1, domain:DOMAIN,
          session:birth.session, parent:key, attempt:message.attempt, operation:birth.operation,
          incarnation:stamp.id, nonce:clock.nonce()});
        seen.add(episode);
        pending.set(key, {birth, stamp, challenge, sender:{...browserSender}, state:'PENDING'});
        reply = challenge;
      } else {
        const p = pending.get(key);
        if (!p || p.state !== 'PENDING' || p.challenge.attempt !== message.attempt ||
            p.challenge.incarnation !== message.incarnation || !clock.isCurrent(p.stamp) ||
            JSON.stringify(p.sender) !== JSON.stringify(browserSender)) return reply;
        if (mutation !== 'disableProofConsumption') p.state = 'VERIFYING';
        const verified = await deps.verify(birth.verifier, transcript(p.challenge, p.sender), message.signature);
        const current = await deps.lookupEnrollment(key, browserSender);
        if (!verified || (mutation !== 'disableIncarnationFence' && !clock.isCurrent(p.stamp)) ||
            current !== birth || pending.get(key) !== p) {
          pending.delete(key); return reply;
        }
        const spend = await deps.readSpent(birth);
        if (mutation !== 'disableIncarnationFence' && !clock.isCurrent(p.stamp)) {
          pending.delete(key); return reply;
        }
        const finalBirth = await deps.lookupEnrollment(key, browserSender);
        if (pending.get(key) !== p || finalBirth !== birth ||
            (mutation !== 'disableIncarnationFence' && !clock.isCurrent(p.stamp))) return reply;
        if (mutation !== 'disableProofConsumption') { p.state='CLOSED'; pending.delete(key); }
        reply = result('AUTHENTICATED_PARENT', spend === 'SPENT' ? 'SPENT_OPERATION' : 'UNKNOWN');
      }
    } catch { reply = result('UNKNOWN'); }
    return reply;
  }
  return Object.freeze({
    // Sink is owned once per received message, never an acquisition continuation.
    async receive(message, sender) { const reply = await handle(message, sender); deps.respond(reply); return reply; }
  });
}
export { DOMAIN };
