// A small, explicit expression grammar and Taylor-mode automatic differentiation.
// No eval(), remote compute service, or symbolic high-order derivatives.
export const MAX_DEGREE = 100;
const functionNames = new Set(['sin','cos','tan','csc','sec','cot','sinh','cosh','tanh','csch','sech','coth','exp','ln','log','log10','sqrt','root','abs','asin','acos','atan','arcsin','arccos','arctan']);
const aliases = {arcsin:'asin',arccos:'acos',arctan:'atan',ln:'log'};
const superscript = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+'};
export function normalize(input) {
  return input.trim().replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=/i,'')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g,s=>'^('+[...s].map(c=>superscript[c]).join('')+')')
    .replace(/π/g,'pi').replace(/ℯ/g,'e').replace(/[−–]/g,'-')
    .replace(/[×·⋅]/g,'*').replace(/÷/g,'/').replace(/√/g,'sqrt')
    .replace(/\*\*/g,'^').replace(/[\[{]/g,'(').replace(/[\]}]/g,')')
    .replace(/\bln\b/gi,'log').replace(/\b(?:arcsin|arccos|arctan)\b/gi,s=>aliases[s.toLowerCase()])
    // MathLive exports \operatorname{log} as "l o g" in ASCIIMath.
    .replace(/([a-z])\s+(?=[a-z])/gi,'$1');
}

export function parse(input, allowX=true) {
  const source=normalize(input);
  if (!source) throw new Error('함수를 입력해 주세요. 예: sin x 또는 1/(1+x^2)');
  if (source.length>500) throw new Error('수식은 500자 이내로 입력해 주세요.');
  const tokens=[]; let position=0;
  const known=[...functionNames,'pi','x','e'].sort((a,b)=>b.length-a.length);
  while(position<source.length){
    const rest=source.slice(position);
    if(/^\s/.test(rest)){position++;continue;}
    const num=rest.match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
    if(num){tokens.push({type:'number',value:Number(num[0])});position+=num[0].length;continue;}
    if('+-*/^(),|_'.includes(rest[0])){tokens.push({type:rest[0]});position++;continue;}
    const lower=rest.toLowerCase();
    const name=known.find(n=>lower.startsWith(n));
    if(name){tokens.push({type:'name',value:aliases[name]||name});position+=name.length;continue;}
    throw new Error(`“${rest.slice(0,12)}” 부분을 읽을 수 없습니다. 변수는 x를 사용해 주세요.`);
  }
  tokens.push({type:'end'});let at=0,depth=0;
  const peek=()=>tokens[at];
  const take=type=>{if(peek().type!==type) throw new Error(type===')'?'닫는 괄호 )가 필요합니다.':`“${type}” 부분을 확인해 주세요.`);return tokens[at++];};
  const constant=v=>({type:'constant',value:v});
  const binary=(op,left,right)=>({type:'binary',op,left,right});
  const call=(name,args)=>({type:'function',name,args});
  function group(){take('('); const v=expression(0);take(')');return v;}
  function argument(){
    if(peek().type==='(')return group();
    let value=expression(21);
    // sin 2x means sin(2*x); sin x cos x means sin(x)*cos(x).
    while(peek().type==='number'||peek().type==='name'&&['x','pi','e'].includes(peek().value))
      value=binary('*',value,expression(21));
    return value;
  }
  function primary(){
    if(++depth>80)throw new Error('괄호가 너무 깊습니다. 수식을 조금 줄여 주세요.');
    let result; const token=peek();
    if(token.type==='number'){at++;if(!Number.isFinite(token.value))throw new Error('숫자가 너무 큽니다.');result=constant(token.value);}
    else if(token.type==='+'||token.type==='-'){at++;const v=expression(25); result=token.type==='-'?{type:'negate',arg:v}:v;}
    else if(token.type==='(')result=group();
    else if(token.type==='|'){at++;const arg=expression(0);take('|');result=call('abs',[arg]);}
    else if(token.type==='name'){
      at++;const name=token.value;
      if(name==='x'){if(!allowX)throw new Error('전개점에는 x 없이 숫자나 pi를 입력해 주세요.');result={type:'variable'};}
      else if(name==='pi'||name==='e')result={type:'constant',value:name==='pi'?Math.PI:Math.E,name};
      else {
        let power=null,base=null;
        if(peek().type==='_'){at++;base=peek().type==='('?group():primary();}
        if(peek().type==='^'){at++;power=peek().type==='('?group():primary();}
        let args;
        if(peek().type==='('){
          at++;args=[expression(0)];
          while(peek().type===','){at++;args.push(expression(0));}
          take(')');
        } else args=[argument()];
        if(name==='root'&&args.length===1)args.push(argument());
        const arity=name==='root'?2:(name==='log'?null:1);
        if(arity!==null&&args.length!==arity||name==='log'&&![1,2].includes(args.length))throw new Error(`${name}의 입력 개수를 확인해 주세요.`);
        if(base){if(name!=='log')throw new Error('밑 표기는 log에서 사용할 수 있어요.');args.push(base);}
        result=call(name,args);
        if(power)result=binary('^',result,power);
      }
    }else throw new Error('수식의 빈칸이나 괄호를 확인해 주세요.');
    depth--;return result;
  }
  function expression(min){
    let left=primary();
    while(true){
      const type=peek().type;
      let op=type,precedence=type==='+'||type==='-'?10:type==='*'||type==='/'?20:type==='^'?30:0;
      const implicit=type==='name'||type==='number'||type==='(';
      if(implicit){op='*';precedence=20;}
      if(!precedence||precedence<min)break;
      if(!implicit)at++;
      const right=expression(precedence+(op==='^'?0:1));left=binary(op,left,right);
    }
    return left;
  }
  const tree=expression(0);
  if(peek().type!=='end')throw new Error('닫히지 않은 괄호나 불필요한 기호가 있습니다.');
  return tree;
}

export function scalar(node,x){
  if(node.type==='constant')return node.value;
  if(node.type==='variable')return x;
  if(node.type==='negate')return -scalar(node.arg,x);
  if(node.type==='binary'){
    const a=scalar(node.left,x),b=scalar(node.right,x);
    return node.op==='+'?a+b:node.op==='-'?a-b:node.op==='*'?a*b:node.op==='/'?a/b:Math.pow(a,b);
  }
  const a=node.args.map(v=>scalar(v,x)),u=a[0];
  switch(node.name){
    case 'sin':return Math.sin(u);case 'cos':return Math.cos(u);case 'tan':return Math.tan(u);
    case 'csc':return 1/Math.sin(u);case 'sec':return 1/Math.cos(u);case 'cot':return 1/Math.tan(u);
    case 'sinh':return Math.sinh(u);case 'cosh':return Math.cosh(u);case 'tanh':return Math.tanh(u);
    case 'csch':return 1/Math.sinh(u);case 'sech':return 1/Math.cosh(u);case 'coth':return 1/Math.tanh(u);
    case 'exp':return Math.exp(u);case 'log':return a.length===2?Math.log(u)/Math.log(a[1]):Math.log(u);
    case 'log10':return Math.log10(u);case 'sqrt':return Math.sqrt(u);case 'abs':return Math.abs(u);
    case 'asin':return Math.asin(u);case 'acos':return Math.acos(u);case 'atan':return Math.atan(u);
    case 'root':return Number.isInteger(u)&&Math.abs(u%2)===1?Math.sign(a[1])*Math.pow(Math.abs(a[1]),1/u):Math.pow(a[1],1/u);
  }
}

// Jets contain coefficients f^(k)(a)/k!, not derivative values.
export function coefficients(tree,a,n=MAX_DEGREE){
  const zero=()=>Array(n+1).fill(0);
  const constant=v=>{const c=zero();c[0]=v;return c;};
  const add=(u,v,sign=1)=>u.map((x,k)=>x+sign*v[k]);
  const scale=(u,v)=>u.map(x=>x*v);
  const mul=(u,v)=>{const c=zero();for(let k=0;k<=n;k++)for(let j=0;j<=k;j++)c[k]+=u[j]*v[k-j];return c;};
  const divide=(u,v)=>{
    if(v[0]===0)throw new Error('전개점에서 분모가 0입니다. 전개점을 바꿔 주세요.');
    const c=zero();for(let k=0;k<=n;k++){let value=u[k];for(let j=1;j<=k;j++)value-=v[j]*c[k-j];c[k]=value/v[0];}return c;
  };
  const derivative=u=>u.map((_,k)=>k<n?(k+1)*u[k+1]:0);
  const integral=(u,c0)=>{const c=zero();c[0]=c0;for(let k=1;k<=n;k++)c[k]=u[k-1]/k;return c;};
  const exponential=u=>{const c=constant(Math.exp(u[0]));for(let k=1;k<=n;k++){for(let j=1;j<=k;j++)c[k]+=j*u[j]*c[k-j];c[k]/=k;}return c;};
  const logarithm=u=>{if(!(u[0]>0))throw new Error('로그의 진수는 전개점에서 양수여야 합니다.');return integral(divide(derivative(u),u),Math.log(u[0]));};
  const trig=(u,hyperbolic=false)=>{
    const s=constant(hyperbolic?Math.sinh(u[0]):Math.sin(u[0]));
    const c=constant(hyperbolic?Math.cosh(u[0]):Math.cos(u[0]));
    for(let k=1;k<=n;k++){for(let j=1;j<=k;j++){s[k]+=j*u[j]*c[k-j];c[k]+=(hyperbolic?1:-1)*j*u[j]*s[k-j];}s[k]/=k;c[k]/=k;}return [s,c];
  };
  const pow=(u,v)=>{
    if(v.slice(1).every(x=>x===0)&&Number.isInteger(v[0])&&Math.abs(v[0])<=10000){
      let count=Math.abs(v[0]),result=constant(1),base=u;
      while(count){if(count%2)result=mul(result,base);count=Math.floor(count/2);if(count)base=mul(base,base);}
      return v[0]<0?divide(constant(1),result):result;
    }
    if(!(u[0]>0))throw new Error('분수·변수 지수의 밑은 전개점에서 양수여야 합니다.');
    return exponential(mul(v,logarithm(u)));
  };
  function visit(node){
    if(node.type==='constant')return constant(node.value);
    if(node.type==='variable'){const c=constant(a);if(n)c[1]=1;return c;}
    if(node.type==='negate')return scale(visit(node.arg),-1);
    if(node.type==='binary'){
      const u=visit(node.left),v=visit(node.right);
      return node.op==='+'?add(u,v):node.op==='-'?add(u,v,-1):node.op==='*'?mul(u,v):node.op==='/'?divide(u,v):pow(u,v);
    }
    const args=node.args.map(visit),u=args[0],name=node.name;
    if(['sin','cos','tan','csc','sec','cot','sinh','cosh','tanh','csch','sech','coth'].includes(name)){
      const [s,c]=trig(u,name.includes('h'));
      if(['tan','sec','tanh','sech'].includes(name)&&Math.abs(c[0])<1e-14)throw new Error('전개점이 극점에 너무 가까워요. 전개점을 바꿔 주세요.');
      if(['cot','csc','coth','csch'].includes(name)&&Math.abs(s[0])<1e-14)throw new Error('전개점이 극점에 너무 가까워요. 전개점을 바꿔 주세요.');
      return ['sin','sinh'].includes(name)?s:['cos','cosh'].includes(name)?c:['tan','tanh'].includes(name)?divide(s,c):['csc','csch'].includes(name)?divide(constant(1),s):['sec','sech'].includes(name)?divide(constant(1),c):divide(c,s);
    }
    if(name==='exp')return exponential(u);
    if(name==='log'||name==='log10')return args.length===2?divide(logarithm(u),logarithm(args[1])):name==='log10'?scale(logarithm(u),1/Math.LN10):logarithm(u);
    if(name==='sqrt')return pow(u,constant(0.5));
    if(name==='root'){
      if(!args[0].slice(1).every(v=>v===0)||!Number.isInteger(u[0])||u[0]===0)throw new Error('n제곱근의 n에는 0이 아닌 정수를 넣어 주세요.');
      const base=args[1];
      return base[0]<0&&Math.abs(u[0]%2)===1?scale(pow(scale(base,-1),constant(1/u[0])),-1):pow(base,constant(1/u[0]));
    }
    if(name==='abs'){if(u[0]===0)throw new Error('절댓값 내부가 0인 점은 지원하지 않습니다.');return scale(u,Math.sign(u[0]));}
    if(name==='atan')return integral(divide(derivative(u),add(constant(1),mul(u,u))),Math.atan(u[0]));
    if(name==='asin'||name==='acos'){
      if(!(Math.abs(u[0])<1))throw new Error('역삼각함수 내부 값은 전개점에서 -1과 1 사이여야 합니다.');
      const d=divide(derivative(u),pow(add(constant(1),mul(u,u),-1),constant(0.5)));
      return integral(name==='acos'?scale(d,-1):d,name==='acos'?Math.acos(u[0]):Math.asin(u[0]));
    }
    throw new Error('지원하지 않는 함수입니다.');
  }
  const result=visit(tree);
  if(result.some(v=>!Number.isFinite(v)))throw new Error('계수가 수치 범위를 벗어났습니다. 전개점이나 함수를 바꿔 주세요.');
  return result;
}

export function polynomial(c,h,n){let y=c[n];for(let k=n-1;k>=0;k--)y=y*h+c[k];return y;}
export function plain(node){
  if(node.type==='constant')return node.name||String(node.value);
  if(node.type==='variable')return 'x';
  if(node.type==='negate')return '-('+plain(node.arg)+')';
  if(node.type==='binary')return '('+plain(node.left)+node.op+plain(node.right)+')';
  return node.name+'('+node.args.map(plain).join(',')+')';
}
export function latex(node){
  if(node.type==='constant')return node.name==='pi'?'\\pi':node.name||String(node.value);
  if(node.type==='variable')return 'x';
  if(node.type==='negate')return '-\\left('+latex(node.arg)+'\\right)';
  if(node.type==='binary'){
    const u=latex(node.left),v=latex(node.right);
    if(node.op==='/')return `\\frac{${u}}{${v}}`;
    if(node.op==='^')return `{\\left(${u}\\right)}^{${v}}`;
    return `\\left(${u}${node.op==='*'?'\\cdot ':node.op}${v}\\right)`;
  }
  const u=latex(node.args[0]);
  if(node.name==='sqrt')return `\\sqrt{${u}}`;
  if(node.name==='root')return `\\sqrt[${u}]{${latex(node.args[1])}}`;
  if(node.name==='abs')return `\\left|${u}\\right|`;
  const name=node.name==='log'?'ln':node.name==='asin'?'arcsin':node.name==='acos'?'arccos':node.name==='atan'?'arctan':node.name;
  return `\\operatorname{${node.name==='log'&&node.args.length===2?'log':name}}${node.args.length===2?'_{'+latex(node.args[1])+'}':''}\\left(${u}\\right)`;
}
