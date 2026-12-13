import {createInterface} from 'node:readline';
import {setTimeout as sleep} from 'node:timers/promises';
import {createDesk,bench} from './src/desk.mjs';

const live=createDesk();
const [action='replay',field,quantity]=process.argv.slice(2);
const demo=process.env.FLOATCHECK_REPLAY==='1';
const claim=field&&quantity?{field,quantity}:undefined;
const out=x=>console.log(JSON.stringify(x));
const inspect=async c=>demo?bench('replay',c):live(c);

async function serve(){
  const tool={name:'audit_sol_supply',description:'Check SOL total or circulating supply against CoinGecko and finalized Solana. Optional quantity, e.g. 594.33M. Always preserve mode, timestamps, attribution and HOLD decisions.',
    inputSchema:{type:'object',properties:{field:{type:'string',enum:['total','circulating']},quantity:{type:'string',maxLength:32}},additionalProperties:false}};
  for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
    let msg;
    try {msg=JSON.parse(line)}catch{out({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}});continue}
    if(msg?.id===undefined)continue;
    const base={jsonrpc:'2.0',id:msg.id},send=result=>out({...base,result});
    switch(msg.method){
      case 'initialize':{
        const requested=msg.params?.protocolVersion;
        const protocolVersion=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(requested)?requested:'2025-11-25';
        send({protocolVersion,capabilities:{tools:{}},serverInfo:{name:'floatcheck',version:'1.0.0'}});break;
      }
      case 'ping':send({});break;
      case 'tools/list':send({tools:[tool]});break;
      case 'tools/call':{
        const a=msg.params?.arguments??{};
        const valid=typeof a==='object' && !Array.isArray(a) && msg.params?.name===tool.name && Object.keys(a).every(k=>['field','quantity'].includes(k)) &&
          (Object.keys(a).length===0||(['total','circulating'].includes(a.field)&&typeof a.quantity==='string'&&a.quantity.length<=32));
        if(!valid){out({...base,error:{code:-32602,message:'Supply check needs no arguments or both field and quantity.'}});break;}
        const result=await inspect(a.quantity===undefined?undefined:{field:a.field,quantity:a.quantity});
        send({content:[{type:'text',text:JSON.stringify(result)}],isError:false});break;
      }
      default:out({...base,error:{code:-32601,message:'Unsupported method'}});
    }
  }
}

if(action==='mcp')await serve();
else if(action==='watch'){
  const seconds=Number(process.env.FLOATCHECK_SECONDS||180);
  if(!Number.isInteger(seconds)||seconds<60||seconds>86400)throw Error('Choose 60 to 86400 seconds');
  let previous;
  do{
    const report=await inspect(claim);
    const state=[report.audit.action,report.claim?.verdict].join('/');
    out({event:!previous?'initial':state===previous?'heartbeat':'transition',...report});
    previous=state;
    await sleep(seconds*1000);
  }while(true);
}else if(action==='capture')out(await inspect(claim));
else if(['stale','drift','replay'].includes(action))out(bench(action,claim));
else {console.error('Use capture, replay, stale, drift, watch or mcp.');process.exitCode=1;}
