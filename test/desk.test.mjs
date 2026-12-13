import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {evaluate,verifyClaim} from '../src/audit.mjs';
import {createDesk,fixture,bench,sample} from '../src/desk.mjs';
import {collect} from '../src/collect.mjs';
const t=Date.parse(sample.observed);
const verdict=(q,f='circulating')=>verifyClaim(sample,f,q,t).verdict;

test('recorded observations reconcile and stay labeled as replay',()=>{
  const r=bench('replay');
  assert.equal(r.mode,'replay');
  assert.equal(r.audit.action,'PASS');
  assert.equal(r.audit.gapSec,83);
  assert.deepEqual(r.audit.checks.map(c=>c.delta),[7.806,23.77]);
  assert.match(r.attribution,/coingecko.com/);
});
test('equal rounding for both sources, label reversal and extra precision',()=>{
  assert.equal(verdict('594.33M SOL'),'SUPPORTED');
  assert.equal(verdict('639.19M'),'MISLABELED');
  assert.equal(verdict('639.19m','total'),'SUPPORTED');
  assert.equal(verdict('594327050'),'REVIEW');
  assert.equal(verdict('515.123M'),'UNSUPPORTED');
});
test('invalid or too loose inputs do not pass',()=>{
  for(const q of ['.1B','0 SOL','6e8','1B','NaN','-1','594.33M USD','594327050.366285910',''])
    assert.equal(verdict(q),'INVALID',q);
});
test('an edit has to be rechecked and no correction is offered if the pair is unreliable',()=>{
  const claim={field:'circulating',quantity:'639.19M'};
  const r=bench('replay',claim);
  assert.equal(r.editor.action,'REQUEST_EDIT');
  assert.equal(r.editor.replacement,'594.33M');
  assert.equal(bench('replay',{...claim,quantity:r.editor.replacement}).editor.action,'ACCEPT_FIGURE');
  assert.deepEqual(bench('drift',claim).editor,{action:'WITHHOLD'});
  assert.deepEqual(bench('stale',claim).editor,{action:'WITHHOLD'});
});
test('stale and divergent comparisons block even a superficially correct claim',()=>{
  for(const [mode,result] of [['stale','HOLD'],['drift','REVIEW']]){
    const r=bench(mode,{field:'total',quantity:'639.19M'});
    assert.equal(r.audit.action,result);
    assert.equal(r.claim.verdict,result);
  }
  assert.equal(bench('drift').audit.checks[0].bp,30);
  assert.equal(bench('replay').audit.action,'PASS');
});
test('clock errors or impossible observations are withheld',()=>{
  for(const edit of [s=>s.cg=null,s=>s.cg.time='invalid',s=>s.chain.slot=null,
    s=>s.chain.commitment='processed',s=>s.cg.url='other',s=>s.chain.nonCirculating++,
    s=>s.chain.total=NaN,s=>s.cg.circulating=s.cg.total+1,s=>s.cg.time=new Date(t+11000).toISOString()]){
    const s=fixture();edit(s);assert.equal(evaluate(s,t).action,'HOLD');
  }
  assert.equal(evaluate(undefined,t).action,'HOLD');
});
test('aging the pair by one millisecond past the limit changes the decision',()=>{
  const limit=Date.parse(sample.cg.time)+300000;
  assert.equal(evaluate(sample,limit).action,'PASS');
  assert.equal(evaluate(sample,limit+1).action,'HOLD');
});
test('a concurrent burst makes a single request, failure never reuses an older sample',async()=>{
  let now=t,calls=0;
  const live=createDesk(async()=>{if(++calls===2)throw Error('missing');return sample},()=>now);
  const results=await Promise.all(Array.from({length:8},()=>live()));
  assert.ok(results.every(r=>r.audit.action==='PASS'));
  assert.equal(calls,1);
  now+=59999;await live();assert.equal(calls,1);
  now++;
  const failed=await live();
  assert.equal(failed.audit.action,'HOLD');
  assert.equal(failed.source,undefined);
  await live();assert.equal(calls,2);
  now+=60000;assert.equal((await live()).audit.action,'PASS');
  assert.equal(calls,3);
});
test('collector passes finalized slot to block-time lookup and converts lamports to SOL',async ctx=>{
  const seen=[];
  ctx.mock.method(globalThis,'fetch',async(url,options)=>{
    const req=options.body?JSON.parse(options.body):null;
    seen.push(req);
    const value=!req?[{id:'solana',symbol:'sol',last_updated:sample.cg.time,total_supply:90,circulating_supply:70}]:
      {result:req.method==='getSupply'?{context:{slot:34},value:{total:90e9,circulating:70e9,nonCirculating:20e9}}:Math.floor(t/1000)};
    return {ok:true,json:async()=>value};
  });
  const r=await collect();
  assert.equal(seen.find(x=>x?.method==='getSupply').params[0].commitment,'finalized');
  assert.deepEqual(seen.find(x=>x?.method==='getBlockTime').params,[34]);
  assert.equal(r.chain.circulating,70);
  assert.equal(evaluate(r,t).action,'PASS');
});
test('a browser RPC restriction leaves CoinGecko visible and prevents a verdict or edit',async ctx=>{
  ctx.mock.method(globalThis,'fetch',async(url,options)=>{
    if(options.body)return {ok:false,status:403};
    return {ok:true,json:async()=>[{id:'solana',symbol:'sol',last_updated:sample.cg.time,total_supply:90,circulating_supply:70}]};
  });
  const partial=await collect({showPartial:true});
  assert.equal(partial.cg.total,90);
  assert.equal(partial.chain,null);
  assert.equal(evaluate(partial,t).action,'HOLD');
  assert.equal(verifyClaim(partial,'circulating','594.33M',t).verdict,'HOLD');
  await assert.rejects(collect(),/403/);
});
test('MCP initializes, lists one tool, verifies a claim and rejects broken arguments',()=>{
  const messages=[{method:'initialize',params:{protocolVersion:'2025-06-18'}},{method:'tools/list'},
    {method:'tools/call',params:{name:'audit_sol_supply',arguments:{field:'circulating',quantity:'639.19M'}}},
    {method:'tools/call',params:{name:'audit_sol_supply',arguments:{field:'total'}}}];
  const input=messages.map((m,i)=>JSON.stringify({id:i,jsonrpc:'2.0',...m})).join('\n')+'\n';
  const p=spawnSync(process.execPath,['agent.mjs','mcp'],{input,encoding:'utf8',env:{...process.env,FLOATCHECK_REPLAY:'1'}});
  assert.equal(p.status,0,p.stderr);
  const [hello,list,result,error]=p.stdout.trim().split('\n').map(s=>JSON.parse(s));
  assert.equal(hello.result.protocolVersion,'2025-06-18');
  assert.equal(list.result.tools[0].name,'audit_sol_supply');
  assert.equal(JSON.parse(result.result.content[0].text).claim.verdict,'MISLABELED');
  assert.equal(error.error.code,-32602);
});
