import {installAuthOnly} from '../worker.mjs';
import {createLedger} from '../ledger.mjs';
import {createFinalWitness} from '../content.mjs';
export const COMPOSITION_ID='GATE_A_ISOLATED_DEV_20261116';
// Selected by the isolated builder only, never by page/DOM/URL state.
export function createWorkerGate(api, options={}) {
  try {
    const ledger=options.ledger||createLedger(globalThis.indexedDB);
    const registrar=installAuthOnly({runtime:api.runtime,ledger});
    return Object.freeze({enabled:true,captureOriginal:registrar.captureOriginal});
  } catch { return null; } // Original install still proceeds if DEV setup fails.
}
export function createContentGate(realm) {
  return Object.freeze({enabled:true,createWitness(snapshot){
    const {owner,document,operationId,generation,targetId,mode}=snapshot;
    return createFinalWitness({runtime:realm.chrome.runtime,owner,document,
      status:snapshot.status,operation:{operationId,generation,targetId,mode},
      isCurrent:refs=>refs.owner===owner&&refs.document===document&&snapshot.current()===true});
  }});
}
