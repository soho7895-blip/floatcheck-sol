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
export async function collect(){
  const [assets,s]=await Promise.all([
    read(MARKET),rpc('getSupply',[{commitment:'finalized',excludeNonCirculatingAccountsList:true}])
  ]);
  const p=assets.find(v=>v.id==='solana'&&v.symbol==='sol');
  if(!p||!Number.isSafeInteger(s?.context?.slot))throw Error('Missing SOL identity or slot.');
  const slot=s.context.slot, block=await rpc('getBlockTime',[slot]);
  if(!Number.isSafeInteger(block)||block<=0)throw Error('Missing block time.');
  // Lamports can exceed JavaScript's safe integer range. Use approximate SOL only.
  const sol=v=>Number.isFinite(v)&&v>=0?v/1e9:null;
  return {observed:new Date().toISOString(),
    cg:{source:'CoinGecko',url:MARKET,time:p.last_updated,total:p.total_supply,circulating:p.circulating_supply},
    chain:{source:'Solana mainnet',url:RPC,method:'getSupply',commitment:'finalized',slot,
    time:new Date(block*1000).toISOString(),total:sol(s.value.total),circulating:sol(s.value.circulating),nonCirculating:sol(s.value.nonCirculating)}};
}
