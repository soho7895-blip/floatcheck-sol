import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
const base=new URL('../',import.meta.url);
const docs=new URL('docs/',base);
await mkdir(docs,{recursive:true});
for(const src of ['web/desk.css','web/desk.mjs','src/audit.mjs','src/collect.mjs','sample.json']){
  await copyFile(new URL(src,base),new URL(src.split('/').at(-1),docs));
}
const html=await readFile(new URL('web/index.html',base),'utf8');
await writeFile(new URL('index.html',docs),html.replace('<body>','<body data-static>'));
await writeFile(new URL('.nojekyll',docs),'');
