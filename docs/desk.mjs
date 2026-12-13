import {record,scenario} from './audit.mjs';

const $=id=>document.getElementById(id);
const set=(id,value)=>{$(id).textContent=value};
const amount=(n,places=2)=>n?.toLocaleString('en-US',{minimumFractionDigits:places,maximumFractionDigits:places})??'—';
const time=t=>t?new Date(t).toISOString().slice(11,19):'';
const signed=x=>(x>0?'+':'')+amount(x,3);
const hosted=document.body.hasAttribute('data-static');
const hint='Paste a number from your draft. K, M and B are accepted.';
let current,claim,timer,refreshId=0,liveRequest;
const details=()=>JSON.stringify(current,null,2);

async function json(path){
  const res=await fetch(path,{cache:'no-store'});
  if(!res.ok)throw Error('Network unavailable');
  return res.json();
}
async function read(mode){
  if(!hosted)return json('./api/audit?mode='+mode);
  if(mode==='live'){
    const {collect}=await import('./collect.mjs');
    if(!liveRequest || Date.now()-liveRequest.time>=60000){
      liveRequest={time:Date.now(),promise:collect({showPartial:true})};
    }
    return {mode,...record(await liveRequest.promise)};
  }
  const s=scenario(await json('./sample.json'),mode);
  return {mode,...record(s,Date.parse(s.observed))};
}
function redraw(){
  if(!current)return;
  const {mode,source:s}=current;
  if(s)current={mode,...record(s,mode==='live'?Date.now():Date.parse(s.observed),claim)};
  const {audit:a,checked}=current;
  const partial=hosted&&mode==='live'&&s?.cg&&!s.chain;
  if(partial)a.why='Solana RPC unavailable. CoinGecko alone cannot verify a claim.';
  document.body.dataset.state=a.action;
  set('badge',a.action);set('decision',a.why);
  const label=mode==='live'?'LIVE':mode==='replay'?'RECORDED':'SIMULATED';
  set('time',label+'  /  '+checked.slice(0,10)+' '+time(checked)+' UTC');
  const pair=a.checks.length===2?s:null;
  const c=pair?.chain,g=partial?s.cg:pair?.cg;
  const pct=c?c.circulating/c.total*100:0;
  set('slot',c?'Slot '+c.slot:'No slot');
  $('block').href='https://explorer.solana.com'+(c?'/block/'+c.slot:'');
  set('percent',c?pct.toFixed(2)+'%':'—');
  $('arc').setAttribute('stroke-dasharray',pct+' 100');
  set('float',amount(c?.circulating));set('locked',amount(c?.nonCirculating));
  set('lag',c?a.gapSec+'s apart':partial?'Single source · unchecked':'Waiting for data');
  set('cgTime',time(g?.time));set('rpcTime',time(c?.time));
  for(const [i,key] of ['circulating','total'].entries()){
    const k=i?'T':'C',diff=a.checks[i];
    set('cg'+k,amount(g?.[key]));set('rpc'+k,amount(c?.[key]));
    set('delta'+k,diff?signed(diff.delta):'—');
    if(diff){
      const bp=document.createElement('small');
      bp.textContent=diff.bp+' bp';
      $('delta'+k).append(bp);
    }
  }
  const msg=current.claim;
  $('fix').hidden=!current.editor.replacement;
  if(!$('fix').hidden)set('fix','Recheck with '+current.editor.replacement+' SOL →');
  if(partial){
    set('verdict','To check both sources, clone the repository and run npm start locally. Recorded pair works here.');
  }else if(msg){
    const bold=document.createElement('b');
    if(msg.verdict!=='SUPPORTED')bold.className='warn';
    bold.textContent=msg.verdict;
    $('verdict').replaceChildren(bold,msg.reason);
  }else set('verdict',s?hint:'Check the source connection, then retry.');
  set('context',partial?'Incomplete pair · market update '+g.time:mode==='replay'?'Recorded pair · checked at capture time':mode==='live'?
    'Live mode · sources refreshed at most once per minute':
    (mode==='stale'?'Simulation · CoinGecko timestamp moved back':'Simulation · circulating supply gap set to 30 bp'));
  set('meta',s?'Observed '+s.observed+' · '+label+' · SOL units, rounded for display.':'No pair returned.');
  set('raw',details());$('save').disabled=false;
  $('demo').disabled=!pair;
  $('verify').querySelector('button').disabled=!pair;
}
async function run(){
  const id=++refreshId,mode=$('mode').value;
  clearInterval(timer);current=null;
  $('save').disabled=$('refresh').disabled=$('demo').disabled=$('verify').querySelector('button').disabled=true;
  set('badge','CHECKING');set('decision','Requesting both sources…');set('time','');set('raw','');
  set('verdict','Checking the selected pair…');$('fix').hidden=true;
  $('banner').nextElementSibling.style.opacity='.5';
  let next;
  try{next=await read(mode)}
  catch{
    next={mode,...record(null)};
    next.audit.why=hosted?'A source did not respond in this browser. Run npm start locally or select Recorded pair.':'Data unavailable. Retry after one minute.';
  }
  if(id!==refreshId)return;
  current=next;
  $('banner').nextElementSibling.style.opacity='';
  $('refresh').disabled=false;
  redraw();
  if(mode==='live'&&current.source)timer=setInterval(redraw,1000);
}
function verify(){
  if(!current)return;
  claim={field:$('field').value,quantity:$('quantity').value.trim()};
  redraw();
}
function clearClaim(){claim=undefined;redraw()}
$('quantity').addEventListener('input',clearClaim);
$('field').addEventListener('change',clearClaim);
$('verify').addEventListener('submit',event=>{event.preventDefault();verify()});
$('demo').onclick=()=>{
  $('field').value='circulating';
  $('quantity').value=(current.source.chain.total/1e6).toFixed(2)+'M';
  verify();
};
$('mode').onchange=$('refresh').onclick=run;
$('fix').onclick=()=>{ $('quantity').value=current.editor.replacement;verify() };
$('more').onclick=()=>{
  const hidden=$('evidence').hidden=!$('evidence').hidden;
  $('more').setAttribute('aria-expanded',String(!hidden));
  set('more',hidden?'View evidence ↓':'Hide evidence ↑');
  if(!hidden)$('evidence').scrollIntoView({block:'start',behavior:'smooth'});
};
$('save').onclick=()=>{
  redraw();
  const url=URL.createObjectURL(new Blob([details()+'\n'],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;link.download='floatcheck-'+current.mode+'-'+current.checked.replace(/\D/g,'').slice(0,14)+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
run();
