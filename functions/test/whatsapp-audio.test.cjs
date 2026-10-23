const {test}=require('node:test');const assert=require('node:assert/strict');const {createHash}=require('node:crypto');
const {incomingContent,mediaUrl,transcribeWhatsApp}=require('../lib/whatsapp-audio');
const bytes=Buffer.from('test audio'),digest=createHash('sha256').update(bytes).digest('base64');
test('audio ingress accepts media IDs and hashes, never sender-provided download URLs',()=>{
 assert.deepEqual(incomingContent({type:'audio',audio:{id:'123',sha256:digest,url:'https://attacker.test'}}),{text:'',audioId:'123',audioSha256:digest});
 assert.equal(incomingContent({type:'audio',audio:{id:'../../x',sha256:digest}}),null);
 assert.equal(incomingContent({type:'image'}),null);
 for(const u of ['http://lookaside.fbsbx.com/x','https://lookaside.fbsbx.com.evil.test','https://localhost','https://user:secret@lookaside.fbsbx.com/'])assert.throws(()=>mediaUrl(u));
});
test('authorized media is integrity checked and transcribed before question is used',async()=>{
 const old=global.fetch;let calls=0;
 global.fetch=async(url,opts)=>{calls++;if(calls===1)return Response.json({id:'123',file_size:bytes.length,mime_type:'audio/ogg',url:'https://lookaside.fbsbx.com/audio'});if(calls===2)return new Response(bytes);const body=JSON.parse(opts.body);assert.equal(body.audio,bytes.toString('base64'));assert.equal(body.language,'pt');return Response.json({success:true,result:{text:'Quais despesas estão pendentes?'}});};
 try{assert.equal(await transcribeWhatsApp({phoneNumberId:'456'},'123',digest),'Quais despesas estão pendentes?');assert.equal(calls,3);}finally{global.fetch=old;}
});
test('wrong hash never reaches AI',async()=>{const old=global.fetch;let calls=0;global.fetch=async()=>++calls===1?Response.json({id:'123',file_size:bytes.length,mime_type:'audio/ogg',url:'https://lookaside.fbsbx.com/a'}):new Response(bytes);try{await assert.rejects(transcribeWhatsApp({},'123','x'.repeat(44)),/não corresponde/);assert.equal(calls,2);}finally{global.fetch=old;}});
