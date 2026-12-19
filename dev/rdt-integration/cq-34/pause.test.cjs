'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),vm=require('node:vm'),{sha,apply}=require('./compose.cjs');
const input=fs.readFileSync(process.argv[2],'utf8'),s=apply(input);
a.equal(sha(s),'770e4ede167da53ba1b71d4ca70b60c8880a0f76be4289cd0efffcd1e620da2f');
new vm.Script(s);
const f={paused:true,visible:true,ready:true,seeking:false,adActive:false,ended:false,position:10,rate:1};
function part(src,x,y,fn,ctx={}){
 const i=src.indexOf(x),j=src.indexOf(y,i);
 a(i>=0&&j>i);return vm.runInNewContext(src.slice(i,j)+'\n'+fn,ctx);
}
const park=part(s,'function parkableLivePause(','function replayReplacementReadiness(','parkableLivePause');
for(const visible of [true,false]){
 a(park({...f,visible}));
 for(const bad of [{ready:false},{paused:false},{ended:true},{adActive:true},{seeking:true},{rate:0},{position:NaN},{visible:undefined}])a(!park({...f,visible,...bad}));
}
for(const src of [input,s]){
 const ctx={privateLive:true,bootstrap:'ACCEPTED',flight:{},ms:0,time:()=>ctx.ms};
 const read=part(src,'let pausedAt=null, pauseReads=','let bgReads=0','liveWindow',ctx);
 a(read(f));a(ctx.flight.presentationExpired);
 for(const ms of [899999,900000,1800000,3600000]){
  ctx.ms=ms;a.equal(read(f),src===s||ms<900000);a(!read({...f,visible:false}));a(!read({...f,adActive:true}));
 }
 ctx.ms=null;a(!read(f));
}
if(process.argv[3])fs.writeFileSync(process.argv[3],s,{flag:'wx'});
console.log('PASS',sha(s));
