const {readFileSync}=require('node:fs');
const {resolve,join}=require('node:path');
const {createRequire}=require('node:module');
const {runInThisContext}=require('node:vm');
const {randomUUID}=require('node:crypto');
const base=process.env.CREDENTIALS_REVIEW_LIB||resolve(__dirname,'../../lib');
const sdk=createRequire(join(base,'integration-credentials.js'));
const projectId='campanha-ulissis-lima-hml';
function load(name,replacements={},expose=[]) {
 const filename=join(base,name+'.js'),module={exports:{}},localRequire=createRequire(filename);
 const extra=expose.length?'\nexports.__test={'+expose.join(',')+'};':'';
 runInThisContext('(function(require,module,exports){'+readFileSync(filename,'utf8')+extra+'\n})',{filename})(id=>Object.hasOwn(replacements,id)?replacements[id]:localRequire(id),module,module.exports);
 return module.exports;
}
function store(project=projectId) {
 const docs=new Map(),reads=[],writes=[];let queue=Promise.resolve(),deny=false;
 const ref=path=>({path,id:path.split('/').at(-1),firestore:db,collection:name=>collection(path+'/'+name),get:async()=>{reads.push(path);if(deny)throw Error('Synthetic permission denial');return {exists:docs.has(path),data:()=>docs.get(path),ref:ref(path)};},
  set:async(value,options)=>{writes.push({path,value});docs.set(path,options?.merge?{...docs.get(path),...value}:value);},delete:async()=>docs.delete(path)});
 const collection=path=>{
  const query={doc:(id=randomUUID())=>ref(path+'/'+id),where:()=>query,orderBy:()=>query,limit:()=>query,select:()=>query,
   get:async()=>{reads.push(path+'/*');const rows=[...docs].filter(([key])=>key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/')).map(([key,value])=>({id:key.split('/').at(-1),data:()=>value,ref:ref(key)}));return {docs:rows,size:rows.length,empty:!rows.length};}};
  return query;
 };
 const db={projectId:project,collection,doc:ref,runTransaction:work=>{
  const run=queue.then(async()=>{const pending=[];const tx={get:r=>r.get(),getAll:async(...refs)=>Promise.all(refs.filter(r=>!Object.hasOwn(r,'fieldMask')).map(r=>r.get())),create:(r,v)=>pending.push(()=>{if(docs.has(r.path))throw Error('Unexpected duplicate fixture');writes.push({path:r.path,value:v});docs.set(r.path,v);}),set:(r,v,options)=>pending.push(()=>{writes.push({path:r.path,value:v});docs.set(r.path,options?.merge?{...docs.get(r.path),...v}:v);})};const result=await work(tx);pending.forEach(w=>w());return result;});queue=run.catch(()=>{});return run;
 },batch:()=>{const items=[];return {set:(r,v)=>items.push([r,v]),commit:async()=>{for(const [r,v]of items)await r.set(v);}};}};
 return {docs,reads,writes,db,deny:()=>{deny=true;}};
}
module.exports={base,sdk,projectId,load,store};
