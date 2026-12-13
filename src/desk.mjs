import {collect} from './collect.mjs';
import {record,scenario} from './audit.mjs';
import {readFileSync} from 'node:fs';

export const sample=JSON.parse(readFileSync(new URL('../sample.json',import.meta.url)));
export function fixture(mode='replay'){
  return scenario(sample,mode);
}
export function bench(mode,claim){
  const s=fixture(mode);
  return {mode,...record(s,Date.parse(s.observed),claim)};
}
export function createDesk(fetchPair=collect,now=Date.now){
  let last, attempted=null, pending;
  async function live(claim){
    if(!pending && (attempted===null || now()-attempted>=60000)){
      attempted=now();
      pending=Promise.resolve().then(fetchPair)
        .then(source=>{last={source}})
        .catch(()=>{last={error:'A source is unavailable. No cached pair was substituted.'}})
        .finally(()=>{pending=null});
    }
    await pending;
    const report=record(last?.source,now(),claim);
    if(last?.error)report.audit.why=last.error;
    return {mode:'live',...report};
  }
  return live;
}
