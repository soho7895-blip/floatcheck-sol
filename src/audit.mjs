export const MARKET = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=solana&sparkline=false';
export const RPC = 'https://api.mainnet-beta.solana.com';
export const rule = Object.freeze({maxAgeSec:300, maxGapSec:300, maxDriftBp:10, clockSkewSec:10});
export const credit='Data provided by CoinGecko https://www.coingecko.com/en/coins/solana';
const finite = Number.isFinite;
const round=(x,n=4)=>Number(x.toFixed(n));

export function scenario(sample,mode){
  const s=structuredClone(sample);
  if(mode==='stale')s.cg.time=new Date(Date.parse(s.observed)-750000).toISOString();
  else if(mode==='drift')s.cg.circulating=s.chain.circulating*1.003;
  else if(mode!=='replay')throw Error('Unknown fixture');
  return s;
}

export function evaluate(s, at=Date.now()){
  const stop=why=>({action:'HOLD',why,checks:[]});
  if(!s?.cg || !s?.chain) return stop('Both CoinGecko and a finalized Solana observation are required.');
  const {cg,chain}=s;
  if(cg.url!==MARKET || chain.url!==RPC || chain.commitment!=='finalized' || !Number.isSafeInteger(chain.slot) || chain.slot<1)
    return stop('Source or commitment could not be verified.');
  for (const r of [cg,chain]){
    if(![r.total,r.circulating].every(v=>finite(v)&&v>0&&v<1e12) || r.circulating>r.total)
      return stop('Missing or inconsistent supply values.');
  }
  if(!finite(chain.nonCirculating)||chain.nonCirculating<0||
     Math.abs(chain.total-chain.circulating-chain.nonCirculating)>0.001)
    return stop('RPC supply components do not reconcile.');
  const ages=[cg,chain].map(r=>(at-Date.parse(r.time))/1000);
  if(!ages.every(finite)||ages.some(t=>t < -rule.clockSkewSec))
    return stop('Invalid or future source timestamp.');
  const gapSec=Math.abs(ages[0]-ages[1]);
  const maxAge=Math.max(...ages);
  const expired=maxAge>rule.maxAgeSec||gapSec>rule.maxGapSec;
  const checks=['circulating','total'].map(field=>{
    const delta=cg[field]-chain[field];
    const bp=delta/chain[field]*10000;
    return {field,delta:round(delta,3),bp:round(bp,6),flag:Math.abs(bp)>rule.maxDriftBp};
  });
  const flags=checks.filter(c=>c.flag).map(c=>c.field);
  const action=expired?'HOLD':flags.length?'REVIEW':'PASS';
  const why=expired?'A source is too old. Wait for a fresh pair before quoting supply.':
    flags.length?'The '+flags.join(' and ')+' supply gap exceeds 10 basis points. Check timing and classifications.':
    'Both supply measures agree within 10 basis points.';
  return {action,why,checks,gapSec:round(gapSec,1),ageSec:ages.map(t=>round(t,1)),maxAge:round(maxAge,1)};
}

// Accept a single quantity, keep its displayed precision and compare its rounding interval to BOTH sources.
export function verifyClaim(s,field,quantity,at=Date.now()){
  const gate=evaluate(s,at);
  if(gate.action!=='PASS') return {verdict:gate.action,reason:gate.why};
  const m=String(quantity).trim().match(/^(\d{1,12})(?:\.(\d{1,9}))?\s*([kmb]?)\s*(?:sol)?$/i);
  if(!m||!['total','circulating'].includes(field))return {verdict:'INVALID',reason:'Enter one positive SOL amount, such as 594.32M.'};
  const unit=({k:1e3,m:1e6,b:1e9})[m[3].toLowerCase()]||1;
  const target=Number(m[1]+'.'+(m[2]||''))*unit, step=unit*10**(-(m[2]||'').length);
  if(target<=0||step>0.01*target) return {verdict:'INVALID',reason:'Use a positive amount with at least three significant digits.'};
  if(!Number.isSafeInteger(Math.round(target/step))||step<1e-6)
    return {verdict:'INVALID',reason:'Use at most six decimal places in SOL. Lamport precision is unavailable.'};
  const agrees=f=>[s.cg,s.chain].map(r=>Math.round(r[f]/step)===Math.round(target/step));
  const tests=agrees(field), other=field==='total'?'circulating':'total';
  const alt=agrees(other);
  if(tests.every(Boolean)&&alt.some(Boolean))return {verdict:'REVIEW',reason:'Rounding hides the distinction between total and circulating supply. Add precision.'};
  if(tests.every(Boolean))return {verdict:'SUPPORTED',reason:'Both sources round to this '+field+' figure at the precision entered.'};
  if(alt.every(Boolean))return {verdict:'MISLABELED',reason:'This matches '+other+' supply. Check the label before publishing.'};
  if(tests.some(Boolean))return {verdict:'REVIEW',reason:'Only one source rounds to this figure. Cite that source or use fewer decimals.'};
  return {verdict:'UNSUPPORTED',reason:'Neither source rounds to this amount. Check the figure and the time.'};
}
// A suggested edit must pass the exact same check as a human-entered figure.
function edit(s,at,audit,claim){
  if(audit.action!=='PASS')return {action:'WITHHOLD'};
  if(!claim)return {action:'READY_FOR_CLAIM'};
  const {field,quantity,verdict}=claim;
  const evidence=[s.cg.url,'https://explorer.solana.com/block/'+s.chain.slot];
  if(verdict==='SUPPORTED')
    return {action:'ACCEPT_FIGURE',field,quantity,evidence};
  if(verdict!=='INVALID'){
    for(let places=2;places>=0;places--){
      const replacement=(s.chain[field]/1e6).toFixed(places)+'M';
      if(verifyClaim(s,field,replacement,at).verdict==='SUPPORTED')
        return {action:'REQUEST_EDIT',field,replacement,evidence};
    }
  }
  return {action:'WITHHOLD'};
}

export function record(s,at=Date.now(),claim){
  const audit=evaluate(s,at);
  const checkedClaim=claim?{...claim,...verifyClaim(s,claim.field,claim.quantity,at)}:undefined;
  return {checked:new Date(at).toISOString(),audit,claim:checkedClaim,editor:edit(s,at,audit,checkedClaim),
    source:s,limits:rule,attribution:credit};
}
