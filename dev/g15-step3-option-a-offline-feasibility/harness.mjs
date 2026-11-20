// Pure offline DEV composition. Sender/storage/restart/effects are simulated.
import { webcrypto } from 'node:crypto';
import { createAuthenticationHandler, exact, transcript, DOMAIN } from './auth-handler.mjs';
export function deferred() {
  let resolve, reject; const promise = new Promise((a,b) => {resolve=a; reject=b;});
  return {promise, resolve, reject};
}
export function controlled() {
  const entered=deferred(), release=deferred();
  return {entered:entered.promise, release:release.resolve, reject:release.reject,
    async wait() { entered.resolve(); return release.promise; }};
}
export const simulatedSender = () => ({id:'fixture_extension',tabId:1,frameId:0,documentId:'fixture_document'});
export function validateSender(s) {
  return exact(s,['id','tabId','frameId','documentId']) && s.id === 'fixture_extension' &&
    Number.isSafeInteger(s.tabId) && s.tabId >= 0 && s.frameId === 0 &&
    typeof s.documentId === 'string' && s.documentId === 'fixture_document';
}
const sameSender = (a,b) => ['id','tabId','frameId','documentId'].every(k => a[k] === b[k]);
const clone = value => structuredClone(value);
export class SimulatedJournalAdapter {
  records = new Map();
  hook = null;
  events;
  constructor(events) {this.events=events; this.records.set('root',{schema:1,session:'fixture_session'});}
  async writeOnce(key,value) {
    this.events.push(`WRITE_${key.toUpperCase()}_BEGIN`);
    if (this.hook) await this.hook(key);
    if (this.records.has(key)) throw Error('DUPLICATE_WRITE');
    this.records.set(key,clone(value));
    this.events.push(`WRITE_${key.toUpperCase()}_COMMIT`);
    return 'COMMITTED';
  }
  async read(key) { return this.records.has(key) ? clone(this.records.get(key)) : null; }
}
export async function createPrivateHolder({fail=false, mutation=''}={}) {
  if (fail) throw Error('KEY_UNAVAILABLE');
  // Actual Node WebCrypto, not browser context confidentiality/durability evidence.
  const key = await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const verifier=await webcrypto.subtle.exportKey('jwk',key.publicKey);
  let retired=false, active=null, consumed=false, signatures=0;
  return Object.freeze({verifier,
    begin(context) { if (retired || active) return false; active=Object.freeze({...context}); return true; },
    retire() {retired=true;},
    async sign(challenge) {
      if (retired || consumed || !active || !exact(challenge,
        ['kind','version','domain','session','parent','attempt','operation','incarnation','nonce']) ||
        challenge.kind !== 'CHALLENGE' || challenge.version !== 1 || challenge.domain !== DOMAIN ||
        !['session','parent','attempt','operation'].every(k=>challenge[k]===active[k])) return null;
      consumed=true; signatures++;
      const signature=await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,
        new TextEncoder().encode(transcript(challenge,active.sender)));
      if (retired) return null;
      return Buffer.from(signature).toString('base64url');
    },
    accept(reply) { return !retired && reply?.authorizedNewEffect===false; },
    count() {return signatures;}
  });
}
export function createSystem({mutation=''}={}) {
  const events=[], counts={originalPorts:0,newPorts:0,reads:0,routes:0,originalEffects:0,authEffects:0,verify:0};
  const journal=new SimulatedJournalAdapter(events);
  let sequence=1, stamp=Object.freeze({id:'worker_1'}), nonce=0;
  const clock=Object.freeze({current:()=>stamp,isCurrent:s=>s===stamp,
    nonce:()=>`nonce_${++nonce}`}); // deterministic fixture, NOT secure challenge randomness
  let attemptSpent=false, retired=false, enrollmentReserved=false, birth=null, spendReserved=false;
  const live=s=>clock.isCurrent(s) && (!retired || mutation==='disableRetirementFence');
  const session='fixture_session', parent='fixture_parent', operation='fixture_operation';
  let rootKeyExpected='root';
  function validSnapshot() {
    const root=journal.records.get(rootKeyExpected), b=journal.records.get('birth'), op=journal.records.get('operation');
    return root?.schema===1 && root.session===session && b && op &&
      exact(root,['schema','session']) && exact(b,['schema','session','parent','operation','writer','sender','verifier']) &&
      exact(op,['schema','session','parent','operation','writer','predecessor']) &&
      b.schema===1 && op.schema===1 && b.parent===parent && op.parent===parent &&
      b.session===session && op.session===session && b.operation===operation && op.operation===operation &&
      b.writer===op.writer && op.predecessor==='birth' && validateSender(b.sender) &&
      !journal.records.has('conflict') && !journal.records.has('inconsistent') &&
      !journal.records.has('stale') && !journal.records.has('duplicateOperation');
  }
  async function lookupEnrollment(p,sender) {
    if (retired || p!==parent || !birth || !validSnapshot() || !sameSender(birth.sender,sender)) return null;
    const stored=journal.records.get('birth');
    return JSON.stringify(stored)===JSON.stringify(birth) ? birth : null;
  }
  async function readSpent(b) {
    const r=journal.records.get('spent');
    return (mutation==='disableJournalIntegrity' || (b===birth && validSnapshot() &&
      exact(r,['schema','session','parent','operation','writer','predecessor','state']) &&
      r.schema===1 && r.session===session && r.parent===parent && r.operation===operation &&
      r.writer===birth.writer && r.predecessor==='operation' && r.state==='SPENT')) ? 'SPENT' : 'UNKNOWN';
  }
  const responses=[];
  let verifyHook=null;
  const deps=Object.freeze({validateSender,lookupEnrollment,readSpent,
    async verify(verifier,text,signature) {
      counts.verify++;
      if (verifyHook) await verifyHook();
      if (typeof signature!=='string' || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
      const pub=await webcrypto.subtle.importKey('jwk',verifier,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
      return webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,Buffer.from(signature,'base64url'),new TextEncoder().encode(text));
    },respond:reply=>responses.push(reply)});
  let auth=createAuthenticationHandler(deps,clock,mutation);
  return {
    events,counts,journal,responses,clock,session,parent,operation,deps,
    restart() {stamp=Object.freeze({id:`worker_${++sequence}`}); auth=createAuthenticationHandler(deps,clock,mutation); events.push('WORKER_RESTART');},
    retire() {retired=true; events.push('PARENT_RETIRED');},
    verifyGate(fn) {verifyHook=fn;},
    attemptSpent:()=>attemptSpent,
    currentAuth:()=>auth,
    async enroll({keyFail=false,reserveFail=false,sender=simulatedSender(),beforeCommit=null}={}) {
      if (attemptSpent) return {status:'DENY'};
      attemptSpent=true; events.push('ATTEMPT_SPENT');
      counts.originalPorts++; events.push('ORIGINAL_PORT');
      const originalStamp=clock.current();
      try {
        const holder=await createPrivateHolder({fail:keyFail});
        if (!validateSender(sender) || !live(originalStamp) || reserveFail || enrollmentReserved) return {status:'DENY'};
        enrollmentReserved=true; events.push('BIRTH_RESERVED');
        const candidate={schema:1,session,parent,operation,writer:originalStamp.id,sender:{...sender},verifier:holder.verifier};
        if (mutation==='disableEnrollmentBarrier') {counts.routes++; events.push('ROUTE');}
        if (beforeCommit) await beforeCommit();
        await journal.writeOnce('birth',candidate);
        await journal.writeOnce('operation',{schema:1,session,parent,operation,writer:originalStamp.id,predecessor:'birth'});
        const actual=await journal.read('birth');
        if (!live(originalStamp) || JSON.stringify(actual)!==JSON.stringify(candidate) || !validSnapshot()) return {status:'UNKNOWN'};
        birth=Object.freeze(candidate); events.push('BIRTH_VERIFIED');
        if (mutation!=='disableEnrollmentBarrier') {counts.routes++; events.push('ROUTE');}
        return {status:'ENROLLED',holder};
      } catch {events.push('ENROLLMENT_UNKNOWN'); return {status:'UNKNOWN'};}
    },
    async spend({beforeEffect=null}={}) {
      if (!birth || spendReserved || !validSnapshot() || retired) return 'DENY';
      spendReserved=true; events.push('SPEND_RESERVED');
      const writerStamp=clock.current();
      if (writerStamp.id!==birth.writer) return 'DENY';
      try {
        const marker={schema:1,session,parent,operation,writer:birth.writer,predecessor:'operation',state:'SPENT'};
        if (mutation==='disableSpendBarrier') {counts.originalEffects++; events.push('ORIGINAL_EFFECT');}
        await journal.writeOnce('spent',marker);
        if (!live(writerStamp) || writerStamp.id!==birth.writer || await readSpent(birth)!=='SPENT') return 'UNKNOWN';
        events.push('SPENT_VERIFIED');
        if (beforeEffect) await beforeEffect();
        if (!live(writerStamp)) return 'UNKNOWN';
        if (mutation!=='disableSpendBarrier') {counts.originalEffects++; events.push('ORIGINAL_EFFECT');}
        return 'EFFECT_ATTEMPTED';
      } catch {events.push('SPEND_UNKNOWN'); return 'UNKNOWN';}
    },
    init(attempt='attempt_1') {return {kind:'INIT',version:1,session,parent,attempt};},
    proof(challenge,signature) {return {kind:'PROOF',version:1,session,parent,attempt:challenge.attempt,incarnation:challenge.incarnation,signature};},
    async receive(m,sender=simulatedSender()) { return auth.receive(m,sender); },
    async prepareProof(holder,attempt='attempt_1') {
      holder.begin({session,parent,operation,attempt,sender:simulatedSender()});
      const challenge=await auth.receive(this.init(attempt),simulatedSender());
      const signature=await holder.sign(challenge);
      return {challenge,proof:this.proof(challenge,signature)};
    },
    // Original ACCEPTED continuation is a disjoint spy; auth has no reference to it.
    acceptedState:Object.freeze({state:'ACCEPTED',readContinuation:'UNCHANGED'})
  };
}
