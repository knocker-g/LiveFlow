import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ownedWire, createOwnedBlankSession, qualifyOwnedTransport } from '../tools/g14-z-transport.mjs';
import { ROOT, PROFILE } from '../tools/isolated-edge-environment.mjs';
import { connectQualifiedHost } from '../tools/g14-z-connect.mjs';
class Socket extends EventTarget {
    readyState = 1; commands = [];
    reply(m) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); }
    send(raw) {
        const m = JSON.parse(raw); this.commands.push(m);
        queueMicrotask(() => {
            if (m.method === 'Target.createTarget') this.reply({id:m.id,result:{targetId:'OWNED'}});
            else if (m.method === 'Target.attachToTarget') this.reply({id:m.id,result:{sessionId:'SESSION'}});
            else if (m.method === 'Target.detachFromTarget') {
                this.reply({method:'Target.detachedFromTarget',params:{sessionId:'SESSION',targetId:'OWNED'}});
                this.reply({id:m.id,result:{}});
            } else throw Error('FORBIDDEN_COMMAND');
        });
    }
    close() { this.readyState = 3; queueMicrotask(() => this.dispatchEvent(new Event('close'))); }
}
test('real wire bridge: own blank target only, correlated ACK + adapter detach/close, no Debugger or page work', async()=>{
    const socket = new Socket();
    const result = await qualifyOwnedTransport({socket,
        artifact:{worker:fs.readFileSync('build/g14-s-main-debugger-dev-20261106/dist/worker.js'),provenance:fs.readFileSync('build/g14-s-main-debugger-dev-20261106/provenance.json')},
        binding:{root:ROOT,profile:PROFILE,processId:123,processStarted:'MOCK'},environmentSHA256:'a'.repeat(64)});
    assert.deepEqual(result,{connection:true,correlatedACK:true,detach:true,close:true,listeners:true});
    assert.deepEqual(socket.commands.map(m=>m.method),['Target.createTarget','Target.attachToTarget','Target.detachFromTarget']);
    assert.deepEqual(socket.commands[0].params,{url:'about:blank',background:true});
});
test('send acceptance is not ACK; wrong IDs and malformed response fail, own listener removed', async()=>{
    const socket = new Socket(); socket.send = raw => { const m=JSON.parse(raw); queueMicrotask(()=>socket.reply({id:m.id,result:null})); };
    const wire = ownedWire(socket); await assert.rejects(createOwnedBlankSession(wire,50),/PROTOCOL_INVALID/);
    wire.close(); await new Promise(r=>setImmediate(r)); assert.equal(wire.release(),true);
});
test('missing ACK is bounded and never reported successful', async()=>{
    const socket = new Socket(); socket.send=raw=>{const m=JSON.parse(raw);socket.reply({id:m.id+1,result:{targetId:'WRONG'}});};
    const wire=ownedWire(socket); await assert.rejects(createOwnedBlankSession(wire,10),/ACK_TIMEOUT/);
    wire.close();await new Promise(r=>setImmediate(r));assert.equal(wire.release(),true);
});
test('real connector refuses unqualified host without socket construction', async()=>{
    let sockets=0;class ForbiddenSocket {constructor(){sockets++;throw Error('SOCKET_FORBIDDEN');}}
    for(const proof of [null,{}, {approved:true,root:ROOT,profile:PROFILE,loopbackOnly:false}])
        await assert.rejects(connectQualifiedHost(proof,ForbiddenSocket),/HOST_BINDING_DENIED/);
    assert.equal(sockets,0);
});
