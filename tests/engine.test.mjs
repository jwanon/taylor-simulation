import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parse,scalar,coefficients,polynomial,plain,latex} from '../src/engine.js';
const value=(text,x=0)=>scalar(parse(text),x);
const close=(a,b,tolerance=1e-11)=>assert.ok(Math.abs(a-b)<=tolerance*Math.max(1,Math.abs(b)),`${a} != ${b}`);

test('familiar input notation has explicit, consistent precedence',()=>{
  for(const [text,x,expected] of [
    ['2x',3,6],['(x+1)(x-1)',3,8],['x²+2x+1',2,9],['−x^2',2,-4],
    ['2^3^2',0,512],['sin 2x',Math.PI/4,1],['sin^2 x',Math.PI/4,.5],
    ['sin x cos x',Math.PI/4,.5],['sin(x^2)',Math.sqrt(Math.PI/2),1],
    ['π/4',0,Math.PI/4],['e^x',2,Math.exp(2)],['f(x) = x**3',2,8],
    ['root(3)(x)',-8,-2],['root(3,x)',8,2],['sqrt(1+x)',3,2],
    ['log_2(x)',8,3],['log_(2)(x)',8,3],['log(x,2)',8,3],['ln x',Math.E,1],['|x|',-3,3],
    ['1e-3 x',2,.002],['x⁻²',2,.25],['l o g _2(x)',8,3],['s i n h(x)',1,Math.sinh(1)]
  ])close(value(text,x),expected);
});

test('unsupported input fails without executing code',()=>{
  for(const source of ['process.exit()','x; alert(1)','a+x','sin(','sin()','1 2 +','x!','integrate(x)','x=1',''])
    assert.throws(()=>parse(source),source);
  assert.throws(()=>parse('x',false));
});

test('all coefficients through order 100 agree with closed forms',()=>{
  const n=100;
  const sin=coefficients(parse('sin x'),0,n),exp=coefficients(parse('exp x'),0,n),rational=coefficients(parse('1/(1+x^2)'),0,n),gaussian=coefficients(parse('exp(-x^2)'),0,n);
  let factorial=1,halfFactorial=1;
  for(let k=0;k<=n;k++){
    if(k)factorial*=k;
    close(exp[k]*factorial,1,1e-12);
    close(sin[k]*factorial,k%2?(-1)**((k-1)/2):0,1e-12);
    close(rational[k],k%2?0:(-1)**(k/2),1e-12);
    if(k&&k%2===0)halfFactorial*=k/2;
    close(gaussian[k]*halfFactorial,k%2?0:(-1)**(k/2),1e-12);
  }
});

test('Taylor recurrences agree with independent elementary evaluations',()=>{
  for(const [source,a] of [
    ['tan(x)',0],['log(1+x)',0],['sqrt(1+x)',0],['asin(x)',0],['acos(x)',0],['atan(x)',0],
    ['sinh(x)',0],['cosh(x)',0],['tanh(x)',0],['1/sinh(x)',1],['sech(x)',0],['coth(x)',1],
    ['csc(x)',1],['sec(x)',0],['cot(x)',1],['exp(sin(x))/(1+x^2)',.2],['x^x',1],
    ['root(3,x)',-1],['log(x,2)',2],['abs(x)',-2],['5',0],['x^7',0]
  ]){
    const tree=parse(source),c=coefficients(tree,a,100);
    for(const h of [-.1,-.01,.01,.1])close(polynomial(c,h,100),scalar(tree,a+h),1e-10);
    assert.equal(c.length,101);
  }
});

test('singular and unsupported nonanalytic centers are rejected',()=>{
  for(const [source,a] of [['tan x',Math.PI/2],['1/x',0],['log x',0],['sqrt x',0],['abs x',0],['asin x',1],['x^x',0],['root(0,x)',2]])
    assert.throws(()=>coefficients(parse(source),a,100),source);
});

test('normalization roundtrips and formula output retain expression meaning',()=>{
  for(const text of ['sin x cos x','root(3,x)','log(x,2)','-x^2','exp(sin x)/(1+x^2)']){
    const tree=parse(text),roundtrip=parse(plain(tree));
    close(scalar(tree,.75),scalar(roundtrip,.75));assert.ok(latex(tree).length);
  }
});
