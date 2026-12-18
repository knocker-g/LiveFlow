'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{apply,sha}=require('./compose.cjs');
const base=fs.readFileSync(path.join(process.argv[2],'content.js'),'utf8'),code=apply(base);
a.equal(sha(code),'0749d8d5680000a1db40401dbc22f512f088cb5c7fa5287fe3fbc2a3ab5f165b');
new vm.Script(code);
function accepts(src,connected,correct){
 const expr=src.match(/if \((state\.overlayRoot\?\.isConnected && state\.overlayRoot\.parentElement === player[^;]*?)\) return true;/)[1];
 const player={},overlayRoot={isConnected:true,parentElement:player};
 return new Function('state','player','return '+expr)({overlayRoot,overlaySurface:{isConnected:connected,parentElement:correct?overlayRoot:null}},player);
}
a.equal(accepts(base,false,false),true);
for(const bytes of [code,apply(base,false)]){
 a.equal(accepts(bytes,true,true),true);
 a.equal(accepts(bytes,false,false),false);
 a.equal(accepts(bytes,true,false),false);
}
console.log('Verified pinned composition and overlay ownership');
