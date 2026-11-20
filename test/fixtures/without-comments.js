// Test-only lexical comment removal. Quoted data/regexes are retained, so safety
// mutations cannot hide executable tokens inside a quoted comment-looking value.
function withoutComments(source) {
    let result = '', i = 0, expression = true;
    const prefix = new Set(['return','throw','case','typeof','void','delete','new','yield','await']);
    while (i < source.length) {
        const c = source[i], next = source[i+1];
        if (c === '/' && next === '/') {
            while (i < source.length && source[i] !== '\n') { result += ' '; i++; } continue;
        }
        if (c === '/' && next === '*') {
            const end = source.indexOf('*/',i+2); if (end < 0) throw new SyntaxError('Unterminated comment');
            result += source.slice(i,end+2).replace(/[^\r\n]/g,' '); i=end+2; continue;
        }
        if (c === '"' || c === "'" || c === '`') {
            const quote=c;result+=source[i++];let closed=false;
            while(i<source.length){const value=source[i++];result+=value;
                if(value==='\\'){if(i<source.length)result+=source[i++];continue;}
                if(value===quote){closed=true;break;}}
            if(!closed)throw new SyntaxError('Unterminated string');expression=false;continue;
        }
        if(c==='/'&&expression){
            result+=source[i++];let characterClass=false,closed=false;
            while(i<source.length){const value=source[i++];result+=value;
                if(value==='\\'){if(i<source.length)result+=source[i++];continue;}
                if(value==='[')characterClass=true;if(value===']')characterClass=false;
                if(value==='/'&&!characterClass){closed=true;break;}}
            if(!closed)throw new SyntaxError('Unterminated regex');expression=false;continue;
        }
        if(/[A-Za-z_$]/.test(c)){const start=i++;while(i<source.length&&/[\w$]/.test(source[i]))i++;
            const word=source.slice(start,i);result+=word;expression=prefix.has(word);continue;}
        result+=c;i++;
        if(!/\s/.test(c))expression=!/[\w\])}]/.test(c);
    }
    return result;
}
module.exports={withoutComments};
