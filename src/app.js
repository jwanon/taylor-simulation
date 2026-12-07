import {MathfieldElement,convertLatexToMarkup} from 'mathlive';
import {parse,scalar,plain,latex,polynomial,MAX_DEGREE} from './engine.js';

MathfieldElement.fontsDirectory=new URL('./fonts',document.baseURI).href;
MathfieldElement.soundsDirectory=new URL('./sounds',document.baseURI).href;
const $=id=>document.getElementById(id);
const mf=$('formula');
mf.mathVirtualKeyboardPolicy='manual';
mf.smartFence=true;
mf.keypressSound=null;
mf.plonkSound=null;
const state={mode:'visual',tree:null,source:'sin(x)',a:0,aSource:'0',c:null,n:5,radius:Math.PI,view:0,restoreView:null,yMode:'robust',showError:false,ms:0,playing:false,xs:[],ys:[],limits:[-1.3,1.3],worker:null,request:0,hover:null,pending:false};
const cache=new Map();let animation=null,toastTimer,previewTimer,drawFrame;
const formatter=new Intl.NumberFormat('en-US',{maximumSignificantDigits:7});
const format=x=>!Number.isFinite(x)?'—':x===0?'0':Math.abs(x)>=1e5||Math.abs(x)<1e-4?x.toExponential(4):formatter.format(x);
const rawFormat=x=>Object.is(x,-0)?'0':Number(x.toPrecision(12)).toString();
const math=(target,value)=>{target.innerHTML=convertLatexToMarkup(value,{displayMode:false});};
const notify=message=>{clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,2800);};
function showError(message){$('inputError').textContent=message;$('inputError').hidden=!message;}
function currentInput(){return state.mode==='visual'?mf.getValue('ascii-math'):$('textFormula').value;}
function preview(){
  try{const tree=parse(currentInput());$('interpreted').replaceChildren();const label=document.createElement('span');label.textContent='읽은 수식';const rendered=document.createElement('span');rendered.className='rendered';math(rendered,'f(x)='+latex(tree));$('interpreted').append(label,rendered);$('interpreted').dataset.valid='true';}
  catch(error){$('interpreted').textContent=error.message;$('interpreted').dataset.valid='false';}
}
function schedulePreview(){clearTimeout(previewTimer);previewTimer=setTimeout(preview,100);}
function switchMode(mode){
  if(state.mode===mode)return;
  try{
    const tree=parse(currentInput());
    if(mode==='visual')mf.setValue(latex(tree),{silenceNotifications:true});
    else $('textFormula').value=plain(tree);
  }catch(error){if(mode==='visual'){showError(error.message);return;}$('textFormula').value=currentInput();}
  state.mode=mode;mf.hidden=mode!=='visual';$('textFormula').hidden=mode!=='text';
  $('visualMode').classList.toggle('active',mode==='visual');$('textMode').classList.toggle('active',mode==='text');
  $('visualMode').setAttribute('aria-pressed',String(mode==='visual'));$('textMode').setAttribute('aria-pressed',String(mode==='text'));
  $('symbolToolbar').hidden=mode!=='visual';
  (mode==='visual'?mf:$('textFormula')).focus();preview();
}
function loading(value){state.pending=value;$('loadingOverlay').hidden=!value;$('computeButton').disabled=value;$('computeButton').textContent=value?'계산 중…':'그래프 그리기';}
function stopPlay(){state.playing=false;clearInterval(animation);animation=null;$('playLabel').textContent='차수 자동 재생';document.querySelector('.play-icon').textContent='▶';}
function useComputed(tree,a,aSource,c,ms,source){
  state.tree=tree;state.a=a;state.aSource=aSource;state.source=source;state.c=c;state.ms=ms;state.view=state.restoreView??a;state.restoreView=null;
  showError('');loading(false);resample();update();
}
async function compute(){
  stopPlay();
  try{
    const source=currentInput();const tree=parse(source);const aSource=$('center').value.trim()||'0';
    const a=scalar(parse(aSource,false),0);
    if(!Number.isFinite(a)||Math.abs(a)>1e8)throw new Error('전개점에는 절댓값이 1억 이하인 유한한 실수를 입력해 주세요.');
    if(!Number.isFinite(scalar(tree,a)))throw new Error('전개점에서 원함수가 유한한 실수로 정의되지 않습니다.');
    const id=++state.request,key=plain(tree)+'@'+rawFormat(a);state.worker?.terminate();
    if(cache.has(key)){const saved=cache.get(key);useComputed(tree,a,aSource,saved.c,0,source);return;}
    loading(true);showError('');
    const worker=new Worker(new URL('./worker.js',document.baseURI),{type:'module'});state.worker=worker;
    const timeout=setTimeout(()=>{if(id!==state.request)return;worker.terminate();loading(false);showError('계산 시간이 길어 중단했습니다. 수식을 조금 줄여 다시 시도해 주세요.');},10000);
    worker.onmessage=event=>{
      clearTimeout(timeout);if(event.data.id!==state.request)return;worker.terminate();
      if(event.data.error){loading(false);showError(event.data.error);return;}
      if(cache.size>=8)cache.delete(cache.keys().next().value);
      cache.set(key,{c:event.data.c});useComputed(tree,a,aSource,event.data.c,event.data.ms,source);
    };
    worker.onerror=()=>{clearTimeout(timeout);worker.terminate();if(id===state.request){loading(false);showError('계산기를 시작하지 못했습니다. 페이지를 새로고침해 주세요.');}};
    worker.postMessage({id,tree,a});
  }catch(error){loading(false);showError(error.message);}
}
function quantile(sorted,p){const x=(sorted.length-1)*p,k=Math.floor(x),f=x-k;return sorted[k]+f*(sorted[Math.min(k+1,sorted.length-1)]-sorted[k]);}
function resample(){
  if(!state.tree)return;
  const left=state.view-state.radius,right=state.view+state.radius,count=1601;
  state.xs=Array.from({length:count},(_,i)=>left+(right-left)*i/(count-1));
  state.ys=state.xs.map(x=>scalar(state.tree,x));
  if(state.yMode==='manual'){
    const low=Number($('yMin').value),high=Number($('yMax').value);
    if(Number.isFinite(low)&&Number.isFinite(high)&&low<high)state.limits=[low,high];
    else notify('y축 최소값은 최대값보다 작아야 합니다.');
  }else{
    const values=state.ys.filter(Number.isFinite).sort((a,b)=>a-b);
    let lo,hi;
    if(values.length){lo=quantile(values,state.yMode==='robust'?.05:0);hi=quantile(values,state.yMode==='robust'?.95:1);lo=Math.min(lo,state.c[0]);hi=Math.max(hi,state.c[0]);}
    else lo=hi=state.c[0];
    const span=hi-lo,pad=span>1e-12*Math.max(1,Math.abs(lo),Math.abs(hi))?span*.12:Math.max(1,Math.abs(lo)*.05);
    state.limits=[lo-pad,hi+pad];
  }
  const invalid=state.ys.filter(v=>!Number.isFinite(v)).length;
  const note=$('domainNote');note.hidden=invalid===0;
  note.textContent='실수로 정의되지 않거나 값이 너무 큰 구간은 그래프에서 제외했습니다.';
  $('radius').value=Number(state.radius.toPrecision(6));
}
function numberLatex(value){
  const text=Number(value.toPrecision(6)).toString();
  if(text.includes('e')){const [v,p]=text.split('e');return `${v}\\times10^{${Number(p)}}`;}
  return text;
}
function polynomialLatex(){
  if(!state.c)return '';
  const h=state.a===0?'x':`\\left(x-\\left(${latex(parse(state.aSource,false))}\\right)\\right)`;
  let terms=[],nonzero=0;
  for(let k=0;k<=state.n;k++){
    const value=state.c[k];if(value===0)continue;nonzero++;
    if(terms.length>=8)continue;
    const coefficient=Math.abs(value),sign=value<0?'-':terms.length?'+':'';
    const factor=k&&coefficient===1?'':numberLatex(coefficient);
    terms.push(sign+factor+(k?(factor?'\\,':'')+h+(k>1?`^{${k}}`:''):''));
  }
  return `T_{${state.n}}(x) = `+(terms.join(' ')||'0')+(nonzero>8?' + \\cdots':'');
}
function polynomialText(){
  if(!state.c)return '';
  return `T_${state.n}(x) = `+(state.c.slice(0,state.n+1).map((c,k)=>c===0?'':`(${rawFormat(c)})${k?'*(x-('+state.aSource+'))^'+k:''}`).filter(Boolean).join(' + ')||'0');
}
function update(){
  $('degree').value=state.n;$('degreeNumber').value=state.n;
  $('polynomialTitle').textContent=`${state.n}차 테일러 다항식`;
  const name=plain(state.tree);$('plotTitle').textContent=name==='sin(x)'?'사인 함수의 테일러 근사':name==='cos(x)'?'코사인 함수의 테일러 근사':name==='tan(x)'?'탄젠트 함수의 테일러 근사':`${state.n}차 다항식으로 바라본 함수`;
  $('calculationStatus').textContent=state.ms?`계수 101개 · ${state.ms<1?'< 1':Math.round(state.ms)} ms에 계산`:'계수 캐시 재사용 · 0~100차 준비 완료';
  math($('polynomial'),polynomialLatex());
  if($('coefficientDetails').open)updateTable();
  drawSoon();
}
function updateTable(){
  const body=$('coefficientTable');body.replaceChildren();if(!state.c)return;
  for(let k=0;k<=state.n;k++){
    const row=document.createElement('tr');
    for(const value of [k,rawFormat(state.c[k]),k===0?'상수항':k===1?'(x − a)':`(x − a)^${k}`]){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}
    body.append(row);
  }
}
function degree(value){if(!state.c)return;const n=Number(value);if(!Number.isFinite(n))return;state.n=Math.max(0,Math.min(MAX_DEGREE,Math.round(n)));update();}
function drawSoon(){cancelAnimationFrame(drawFrame);drawFrame=requestAnimationFrame(draw);}
function canvasSetup(canvas){
  const box=canvas.getBoundingClientRect(),ratio=Math.min(window.devicePixelRatio||1,2);
  canvas.width=Math.round(box.width*ratio);canvas.height=Math.round(box.height*ratio);
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);ctx.fillStyle='white';ctx.fillRect(0,0,box.width,box.height);
  return {ctx,w:box.width,h:box.height};
}
function stepFor(range,target=7){const raw=range/target,power=Math.pow(10,Math.floor(Math.log10(raw))),fraction=raw/power;return (fraction<=1?1:fraction<=2?2:fraction<=5?5:10)*power;}
function axes(canvas,error=false){
  const {ctx,w,h}=canvasSetup(canvas);const area={left:59,right:w-21,top:error?15:27,bottom:h-38};
  const xMin=state.view-state.radius,xMax=state.view+state.radius;
  let yMin=state.limits[0],yMax=state.limits[1];
  if(error){
    const finite=state.xs.map((x,i)=>Math.abs(state.ys[i]-polynomial(state.c,x-state.a,state.n))).filter(v=>Number.isFinite(v)&&v>0);
    const max=finite.length?Math.max(...finite):1;
    yMax=Math.max(-12,Math.ceil(Math.log10(max)));yMin=Math.max(-16,yMax-8);
  }
  const tx=x=>area.left+(x-xMin)/(xMax-xMin)*(area.right-area.left),ty=y=>area.bottom-(y-yMin)/(yMax-yMin)*(area.bottom-area.top);
  ctx.font='11px system-ui, sans-serif';ctx.lineWidth=1;ctx.textBaseline='middle';
  const sx=stepFor(xMax-xMin,w<500?5:8),sy=stepFor(yMax-yMin,error?4:7);
  function grid(axis,min,max,step){
    let count=0;for(let v=Math.ceil(min/step)*step;v<=max&&count++<40;v+=step){
      const value=Math.abs(v)<step*1e-10?0:v,pos=axis==='x'?tx(v):ty(v);
      ctx.strokeStyle=value===0?'#c3d0c6':'#eaf0e9';ctx.beginPath();
      if(axis==='x'){ctx.moveTo(pos,area.top);ctx.lineTo(pos,area.bottom);ctx.textAlign='center';ctx.fillStyle='#87968a';ctx.fillText(format(value),pos,area.bottom+19);}
      else{ctx.moveTo(area.left,pos);ctx.lineTo(area.right,pos);ctx.textAlign='right';ctx.fillStyle='#87968a';ctx.fillText(error?'10^'+format(value):format(value),area.left-11,pos);}
      ctx.stroke();
    }
  }
  grid('x',xMin,xMax,sx);grid('y',yMin,yMax,sy);
  ctx.strokeStyle='#dce6dc';ctx.strokeRect(area.left,area.top,area.right-area.left,area.bottom-area.top);
  ctx.fillStyle='#9aa99c';ctx.textAlign='right';ctx.fillText('x',area.right+8,area.bottom+19);
  if(!error){ctx.textAlign='center';ctx.fillText('y',area.left-13,area.top-13);}
  return {ctx,w,h,area,tx,ty,xMin,xMax,yMin,yMax};
}
function path(graph,values,color,width){
  const {ctx,area,tx,ty,yMin,yMax}=graph;ctx.save();ctx.beginPath();ctx.rect(area.left,area.top,area.right-area.left,area.bottom-area.top);ctx.clip();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
  let started=false,previous=null;
  for(let i=0;i<state.xs.length;i++){
    const y=values[i],x=tx(state.xs[i]),screen=ty(y);
    if(!Number.isFinite(y)||y<yMin-3*(yMax-yMin)||y>yMax+3*(yMax-yMin)){started=false;previous=null;continue;}
    if(previous!==null&&Math.abs(screen-previous)>1.5*(area.bottom-area.top))started=false;
    if(started)ctx.lineTo(x,screen);else ctx.moveTo(x,screen);
    started=true;previous=screen;
  }
  ctx.stroke();ctx.restore();
}
let graphGeometry;
function draw(){
  if(!state.c)return;
  const graph=axes($('graph'));graphGeometry=graph;
  const approx=state.xs.map(x=>polynomial(state.c,x-state.a,state.n));
  path(graph,state.ys,'#237458',2.5);path(graph,approx,'#db8b47',2.4);
  const {ctx,area,tx,ty}=graph;
  const cx=tx(state.a),cy=ty(state.c[0]);
  if(cx>=area.left&&cx<=area.right){
    ctx.save();ctx.setLineDash([3,5]);ctx.strokeStyle='#8ca49490';ctx.beginPath();ctx.moveTo(cx,area.top);ctx.lineTo(cx,area.bottom);ctx.stroke();ctx.restore();
    if(cy>=area.top&&cy<=area.bottom){ctx.fillStyle='#254b39';ctx.beginPath();ctx.arc(cx,cy,4,0,Math.PI*2);ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke();}
    ctx.fillStyle='#53765c';ctx.font='italic 12px Georgia';ctx.textAlign='center';ctx.fillText('a',cx,area.top-10);
  }
  if(state.hover!==null){
    const hx=tx(state.hover);ctx.save();ctx.setLineDash([3,4]);ctx.strokeStyle='#99a99a';ctx.beginPath();ctx.moveTo(hx,area.top);ctx.lineTo(hx,area.bottom);ctx.stroke();ctx.restore();
    for(const [value,color] of [[scalar(state.tree,state.hover),'#237458'],[polynomial(state.c,state.hover-state.a,state.n),'#db8b47']]){
      const y=ty(value);if(y>=area.top&&y<=area.bottom){ctx.beginPath();ctx.fillStyle=color;ctx.arc(hx,y,4,0,Math.PI*2);ctx.fill();}
    }
  }
  if(state.showError){const errorGraph=axes($('errorGraph'),true);path(errorGraph,approx.map((v,i)=>{const e=Math.abs(state.ys[i]-v);return e===0?-16:Math.log10(e);}), '#a36d4d',1.8);}
}
function setRadius(value){const r=Number(value);if(!Number.isFinite(r)||r<.00001||r>1000){notify('x축 반경은 0.00001~1000 사이로 입력해 주세요.');return;}state.radius=r;resample();drawSoon();}

$('functionForm').addEventListener('submit',event=>{event.preventDefault();compute();});
mf.addEventListener('input',schedulePreview);$('textFormula').addEventListener('input',schedulePreview);
mf.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();compute();}});
$('visualMode').onclick=()=>switchMode('visual');$('textMode').onclick=()=>switchMode('text');
document.querySelectorAll('[data-insert]').forEach(button=>button.onclick=()=>{mf.focus();mf.insert(button.dataset.insert,{selectionMode:'placeholder'});preview();});
$('keyboardButton').onclick=()=>{mf.focus();window.mathVirtualKeyboard.visible=!window.mathVirtualKeyboard.visible;};
document.querySelectorAll('[data-example]').forEach(button=>button.onclick=()=>{
  const value=button.dataset.example;mf.setValue(latex(parse(value)),{silenceNotifications:true});$('textFormula').value=value;
  $('center').value='0';state.n=5;state.radius=Math.PI;state.yMode='robust';$('yMode').value='robust';$('manualY').hidden=true;
  document.querySelectorAll('[data-example]').forEach(b=>b.classList.toggle('selected',b===button));preview();compute();
});
$('applyCenter').onclick=compute;$('center').addEventListener('keydown',event=>{if(event.key==='Enter')compute();});
$('degree').oninput=event=>{stopPlay();degree(event.target.value);};$('degreeNumber').oninput=event=>{stopPlay();degree(event.target.value);};
$('minus').onclick=()=>{stopPlay();degree(state.n-1);};$('plus').onclick=()=>{stopPlay();degree(state.n+1);};
$('playButton').onclick=()=>{
  if(state.playing){stopPlay();return;}if(!state.c||state.pending)return;
  if(state.n>=100)degree(0);state.playing=true;$('playLabel').textContent='재생 일시정지';document.querySelector('.play-icon').textContent='Ⅱ';
  animation=setInterval(()=>{if(state.n>=100){stopPlay();return;}degree(state.n+1);},450);
};
$('radius').onchange=event=>setRadius(event.target.value);$('zoomIn').onclick=()=>setRadius(state.radius*.8);$('zoomOut').onclick=()=>setRadius(state.radius*1.25);
$('yMode').onchange=event=>{state.yMode=event.target.value;$('manualY').hidden=state.yMode!=='manual';resample();drawSoon();};
for(const name of ['yMin','yMax'])$(name).onchange=()=>{resample();drawSoon();};
$('errorToggle').onchange=event=>{state.showError=event.target.checked;$('errorGraphWrap').hidden=!state.showError;drawSoon();};
$('resetButton').onclick=()=>{state.view=state.a;state.radius=Math.PI;state.yMode='robust';$('yMode').value='robust';$('manualY').hidden=true;resample();drawSoon();};
$('coefficientDetails').addEventListener('toggle',updateTable);
$('helpButton').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
$('helpDialog').addEventListener('click',event=>{if(event.target===$('helpDialog')){const r=$('helpDialog').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)$('helpDialog').close();}});
async function copy(text){try{await navigator.clipboard.writeText(text);return true;}catch{return false;}}
$('copyButton').onclick=async()=>{if(await copy(polynomialText()))notify('현재 다항식을 복사했습니다.');else notify('복사 권한을 사용할 수 없습니다. 아래 수식을 직접 선택해 주세요.');};
$('shareButton').onclick=async()=>{
  if(!state.tree)return;
  const p=new URLSearchParams({f:plain(state.tree),a:state.aSource,n:String(state.n),r:String(state.radius),v:String(state.view),y:state.yMode,e:state.showError?'1':'0'});
  if(state.yMode==='manual'){p.set('lo',$('yMin').value);p.set('hi',$('yMax').value);}
  const url=location.origin+location.pathname+'#'+p.toString();
  if(await copy(url))notify('함수와 설정을 담은 링크를 복사했습니다.');else{history.replaceState(null,'','#'+p.toString());notify('주소창의 링크를 복사해 공유할 수 있습니다.');}
};
$('downloadButton').onclick=()=>{
  if(!state.c)return;
  const canvas=$('graph'),out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height+130;
  const ctx=out.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);ctx.fillStyle='#184532';ctx.font='bold 24px sans-serif';ctx.fillText(`Taylor Simulation · degree ${state.n} · a = ${state.aSource}`,35,40);ctx.font='18px sans-serif';ctx.fillText(plain(state.tree).slice(0,100),35,72);ctx.drawImage(canvas,0,90);
  const link=document.createElement('a');link.download='taylor-simulation.png';link.href=out.toDataURL('image/png');link.click();notify('그래프 이미지를 저장했습니다.');
};
const canvas=$('graph');let dragging=null;
canvas.addEventListener('pointerdown',event=>{if(!state.c)return;dragging={x:event.clientX,view:state.view};canvas.setPointerCapture(event.pointerId);state.hover=null;$('hoverTip').hidden=true;});
canvas.addEventListener('pointermove',event=>{
  if(!graphGeometry||!state.c)return;const rect=canvas.getBoundingClientRect(),px=event.clientX-rect.left,{area}=graphGeometry;
  if(dragging){state.view=dragging.view-(event.clientX-dragging.x)/(area.right-area.left)*2*state.radius;resample();drawSoon();return;}
  if(px<area.left||px>area.right){state.hover=null;$('hoverTip').hidden=true;drawSoon();return;}
  const x=state.view-state.radius+(px-area.left)/(area.right-area.left)*2*state.radius;
  state.hover=x;const f=scalar(state.tree,x),t=polynomial(state.c,x-state.a,state.n),tip=$('hoverTip');
  tip.replaceChildren();for(const value of [`x = ${format(x)}`,`f(x) = ${format(f)}`,`T${state.n}(x) = ${format(t)}`,`절대오차 = ${format(Math.abs(f-t))}`]){const line=document.createElement('div');line.textContent=value;tip.append(line);}
  tip.hidden=false;tip.style.left=Math.min(Math.max(0,px+15),rect.width-195)+'px';tip.style.top=Math.max(5,Math.min(event.clientY-rect.top-15,rect.height-115))+'px';drawSoon();
});
for(const name of ['pointerup','pointercancel'])canvas.addEventListener(name,()=>{dragging=null;});
canvas.addEventListener('pointerleave',()=>{if(!dragging){state.hover=null;$('hoverTip').hidden=true;drawSoon();}});
canvas.addEventListener('wheel',event=>{
  if(!state.c||!graphGeometry)return;event.preventDefault();const rect=canvas.getBoundingClientRect(),{area}=graphGeometry;
  const ratio=Math.max(0,Math.min(1,(event.clientX-rect.left-area.left)/(area.right-area.left))),factor=Math.exp(Math.sign(event.deltaY)*.15);
  const anchor=state.view+(ratio-.5)*2*state.radius,newRadius=Math.max(.00001,Math.min(1000,state.radius*factor));
  state.view=anchor-(ratio-.5)*2*newRadius;state.radius=newRadius;resample();drawSoon();
},{passive:false});
document.addEventListener('keydown',event=>{
  const path=event.composedPath();if(path.some(el=>['INPUT','MATH-FIELD','TEXTAREA','SELECT'].includes(el.tagName))||$('helpDialog').open)return;
  if(['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();stopPlay();degree(state.n+(event.key==='ArrowUp'?1:-1));}
  if(event.code==='Space'){event.preventDefault();$('playButton').click();}
});
new ResizeObserver(drawSoon).observe($('canvasWrap'));

function restore(){
  try{
    const p=new URLSearchParams(location.hash.slice(1));
    if(p.has('f')){const tree=parse(p.get('f'));mf.setValue(latex(tree),{silenceNotifications:true});$('textFormula').value=p.get('f');}
    if(p.has('a'))$('center').value=p.get('a');
    if(p.has('n'))state.n=Math.max(0,Math.min(100,Math.round(Number(p.get('n')))||0));
    const r=Number(p.get('r'));if(r>=.00001&&r<=1000)state.radius=r;
    if(['robust','full','manual'].includes(p.get('y'))){state.yMode=p.get('y');$('yMode').value=state.yMode;$('manualY').hidden=state.yMode!=='manual';}
    if(p.has('lo'))$('yMin').value=p.get('lo');if(p.has('hi'))$('yMax').value=p.get('hi');
    if(p.get('e')==='1'){state.showError=true;$('errorToggle').checked=true;$('errorGraphWrap').hidden=false;}
    // Restore the view together with the asynchronous coefficient result.
    const v=Number(p.get('v'));if(p.has('v')&&Number.isFinite(v)&&Math.abs(v)<1e9)state.restoreView=v;
  }catch(error){showError('공유된 수식을 읽지 못했어요. 기본 예제로 시작합니다.');}
}
restore();preview();compute();
window.addEventListener('hashchange',()=>{restore();preview();compute();});
// Public read-only diagnostics make numerical/UI verification reproducible.
window.taylorSimulation={getState:()=>({n:state.n,a:state.a,source:state.source,pending:state.pending,coefficients:state.c?.slice(),radius:state.radius,view:state.view,yMode:state.yMode}),parse,scalar};
