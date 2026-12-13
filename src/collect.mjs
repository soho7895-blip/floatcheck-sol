import {MARKET, RPC} from './audit.mjs';
async function read(url,options={}){
  const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(11000)});
  if(!r.ok) throw Error((url===RPC?'Solana':'CoinGecko')+' returned HTTP '+r.status);
  return r.json();
}
async function rpc(method,params) {
  const response=await read(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
  if(response.error||response.result==null)throw Error('RPC unavailable for '+method);
  return response.result;
}
async function markets(){
  const assets=await read(MARKET);
  const p=assets.find(v=>v.id==='solana'&&v.symbol==='sol');
  if(!p||![p.total_supply,p.circulating_supply].every(v=>Number.isFinite(v)&&v>0&&v<1e12)||
     p.circulating_supply>p.total_supply||!Number.isFinite(Date.parse(p.last_updated)))
    throw Error('Missing SOL identity or market data.');
  return {source:'CoinGecko',url:MARKET,time:p.last_updated,total:p.total_supply,circulating:p.circulating_supply};
}
async function supply(){
  const s=await rpc('getSupply',[{commitment:'finalized',excludeNonCirculatingAccountsList:true}]);
  if(!Number.isSafeInteger(s?.context?.slot))throw Error('Missing slot.');
  const slot=s.context.slot, block=await rpc('getBlockTime',[slot]);
  if(!Number.isSafeInteger(block)||block<=0)throw Error('Missing block time.');
  // Lamports can exceed JavaScript's safe integer range. Use approximate SOL only.
  const sol=v=>Number.isFinite(v)&&v>=0?v/1e9:null;
  return {source:'Solana mainnet',url:RPC,method:'getSupply',commitment:'finalized',slot,
    time:new Date(block*1000).toISOString(),total:sol(s.value.total),circulating:sol(s.value.circulating),nonCirculating:sol(s.value.nonCirculating)};
}
export async function collect({showPartial=false}={}){
  const [market,chain]=await Promise.allSettled([markets(),supply()]);
  if(market.status==='rejected')throw market.reason;
  if(chain.status==='rejected'&&!showPartial)throw chain.reason;
  return {observed:new Date().toISOString(),cg:market.value,chain:chain.value??null};
}
