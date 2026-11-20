import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Execute ONLY the actual connector's marker parsing block with fake fs input.
// No connector invocation, socket, endpoint, profile or protocol operation.
const source=fs.readFileSync('tools/g14-z-connect.mjs','utf8');
const start=source.indexOf('    const lines = ');
const end=source.indexOf('    const artifact = ',start);
assert(start>=0 && end>start && source.indexOf('    const lines = ',start+1)===-1);
const parse=new Function('fs','ROOT','proof',source.slice(start,end)+'\nreturn port;');
const endpoint='/devtools/browser/SYNTHETIC-ONLY';
const read=(text,port=12345)=>parse({readFileSync:()=>text},'SYNTHETIC_ROOT',{port});

test('expected two fields: LF, CRLF, CR, optional single final line ending',()=>{
    for(const eol of ['\n','\r\n','\r']) for(const suffix of ['',eol])
        assert.equal(read('12345'+eol+endpoint+suffix),12345);
});
test('decimal port only: malformed numeric coercions rejected',()=>{
    for(const [text,port] of [['0x3039',12345],['1e3',1000],['1.5',1.5],['+12345',12345],[' 12345',12345],['12345 ',12345]])
        assert.throws(()=>read(text+'\n'+endpoint,port),/ENDPOINT_DENIED/);
});
test('extra/missing fields and whitespace not silently discarded',()=>{
    for(const text of ['', '12345', '12345\n', '12345\n'+endpoint+'\n\n', '\n12345\n'+endpoint])
        assert.throws(()=>read(text),/ENDPOINT_DENIED/);
});
test('port bounds and exact trusted proof agreement',()=>{
    for(const [text,p] of [['0',0],['65536',65536],['999999',999999],['12345',12346]])
        assert.throws(()=>read(text+'\n'+endpoint,p),/ENDPOINT_DENIED/);
});
test('protocol path format bounded and local only',()=>{
    for(const path of ['http://SYNTHETIC','/devtools/page/SYNTHETIC','/devtools/browser/'+ 'a'.repeat(129),' /devtools/browser/SYNTHETIC'])
        assert.throws(()=>read('12345\n'+path),/ENDPOINT_DENIED/);
});
test('valid decimal modes stay unaffected',()=>{
    for(const p of [1,12345,65535]) assert.equal(read(p+'\n'+endpoint,p),p);
});
test('invalid input cannot leak into thrown diagnostics',()=>{
    const secret='SYNTHETIC_SECRET';
    try{read(secret+'\n'+endpoint);assert.fail('accepted');}catch(e){assert.equal(e.message,'ENDPOINT_DENIED');}
});
test('runner uses parsed port unchanged for exact-port query and proof',()=>{
    const runner=fs.readFileSync('tools/g14-z-controlled.ps1','utf8');
    assert(runner.includes('$port=[int]$lines[0]'));
    assert(runner.includes('Get-G14ZListenerSnapshot -Port $port'));
    assert(runner.includes('port=$port;loopbackOnly=$true'));
});
