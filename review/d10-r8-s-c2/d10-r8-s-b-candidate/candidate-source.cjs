'use strict';
const fs=require('node:fs');
const path=require('node:path');
function compose(scope){
    if(!['content','worker'].includes(scope))throw Error('Unknown source scope');
    return fs.readFileSync(path.join(__dirname,scope+'.source.txt'),'utf8');
}
function moduleSource(code,name){
    const start=code.indexOf('"src/'+name+'.js":function(module,exports,require){\n');
    if(start<0)throw Error('Missing module');
    const next=code.indexOf('\n"src/',start+1);
    return code.slice(start,next>=0?next+1:code.indexOf('};const links=',start));
}
module.exports={compose,moduleSource};
