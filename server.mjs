import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createDesk,bench} from './src/desk.mjs';
const live=createDesk();
const base=new URL('.',import.meta.url);
const files={'/':['web/index.html','text/html'],'/desk.css':['web/desk.css','text/css'],'/desk.mjs':['web/desk.mjs','text/javascript'],'/audit.mjs':['src/audit.mjs','text/javascript']};
const port=Number(process.env.PORT||4187);
const app=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'");
  const reply=(data,type='text/plain',status=200)=>{res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});res.end(data)};
  if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))return reply('Local use only',undefined,403);
  if(req.method!=='GET')return reply('GET only',undefined,405);
  try {
    const u=new URL(req.url,'http://localhost');
    if(u.pathname==='/api/audit'){
      const mode=u.searchParams.get('mode')||'live';
      if(!['live','replay','drift','stale'].includes(mode))return reply('Unknown mode',undefined,400);
      return reply(JSON.stringify(mode==='live'?await live():bench(mode)),'application/json');
    }
    if(!Object.hasOwn(files,u.pathname))return reply('Not found',undefined,404);
    const [path,type]=files[u.pathname];
    return reply(readFileSync(new URL(path,base)),type);
  }catch{return reply('Cannot load this resource',undefined,500)}
});
app.listen(port,'127.0.0.1',()=>console.log('Floatcheck is running at http://127.0.0.1:'+port+'/'));
