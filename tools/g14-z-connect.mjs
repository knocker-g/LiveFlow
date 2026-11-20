import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { qualifyG14SArtifact } from './main-debugger-observer.mjs';
import { qualifyOwnedTransport } from './g14-z-transport.mjs';
import { ROOT, PROFILE } from './isolated-edge-environment.mjs';

// Invoked only by the controlled ownership/bind-verified host runner.
// No endpoint discovery or browser target enumeration.
export async function connectQualifiedHost(proof, Socket = WebSocket) {
    if (proof?.approved !== true || proof.root !== ROOT || proof.profile !== PROFILE ||
        proof.loopbackOnly !== true || proof.endpointOwnerVerified !== true ||
        !Number.isSafeInteger(proof.processId) || proof.processId < 1 ||
        typeof proof.processStarted !== 'string' || !/^[0-9a-f]{64}$/.test(proof.environmentSHA256 || '')) throw Error('HOST_BINDING_DENIED');
    // Match ReadAllLines framing; do not trim away extra fields/whitespace.
    const lines = fs.readFileSync(ROOT + '/DevToolsActivePort', 'utf8').replace(/^\uFEFF/, '').split(/\r\n|[\r\n]/);
    if (lines.at(-1) === '') lines.pop();
    const port = Number(lines[0]);
    if (lines.length !== 2 || !/^[0-9]{1,5}$/.test(lines[0]) || !Number.isInteger(port) ||
        port !== proof.port || port < 1 || port > 65535 ||
        !/^\/devtools\/browser\/[A-Za-z0-9-]{1,128}$/.test(lines[1])) throw Error('ENDPOINT_DENIED');
    const artifact = {worker:fs.readFileSync('build/g14-s-main-debugger-dev-20261106/dist/worker.js'),
        provenance:fs.readFileSync('build/g14-s-main-debugger-dev-20261106/provenance.json')};
    qualifyG14SArtifact(artifact); // Before any socket operation.
    const socket = new Socket('ws://127.0.0.1:' + port + lines[1]);
    const opened = await new Promise(resolve => {
        const timer = setTimeout(() => done(false), 2000);
        const open = () => done(true), error = () => done(false);
        function done(value) {clearTimeout(timer);socket.removeEventListener('open',open);socket.removeEventListener('error',error);resolve(value);}
        socket.addEventListener('open',open);socket.addEventListener('error',error);
    });
    if (!opened) {try {socket.close();} catch {} throw Error('SOCKET_OPEN_UNCONFIRMED');}
    return qualifyOwnedTransport({socket,artifact,binding:{root:ROOT,profile:PROFILE,
        processId:proof.processId,processStarted:proof.processStarted},environmentSHA256:proof.environmentSHA256});
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    let result;
    try {result=await connectQualifiedHost(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));}
    catch {result={connection:false,correlatedACK:false,detach:false,close:false,listeners:false,failure:'TRANSPORT_OR_CLEANUP_UNCONFIRMED'};}
    fs.writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    process.exitCode=Object.values(result).every(x=>x===true)?0:1;
}
