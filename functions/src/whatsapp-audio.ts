import {createHash} from 'node:crypto';
const maxBytes=10*1024*1024;
export function incomingContent(m:any):{text:string;audioId:string;audioSha256:string}|null {
 if(m?.type==='text'&&typeof m.text?.body==='string'&&m.text.body.trim())return {text:m.text.body.slice(0,2000),audioId:'',audioSha256:''};
 if(m?.type==='audio'&&/^\d+$/.test(m.audio?.id||'')&&/^[A-Za-z0-9+/]{43}=$/.test(m.audio?.sha256||''))return {text:'',audioId:m.audio.id,audioSha256:m.audio.sha256};
 return null;
}
export function mediaUrl(value:unknown){
 if(typeof value!=='string')throw Error('URL de áudio inválida.');
 const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='lookaside.fbsbx.com'||u.username||u.password||u.port)throw Error('Origem de áudio não autorizada.');return u;
}
async function readLimited(r:Response){
 if(!r.body||Number(r.headers.get('content-length'))>maxBytes)throw Error('Áudio acima do limite de 10 MB.');
 const reader=r.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes)throw Error('Áudio acima do limite de 10 MB.');chunks.push(value);}}finally{await reader.cancel();}
 return Buffer.concat(chunks);
}
export async function transcribeWhatsApp(cfg:{metaToken?:string;phoneNumberId?:string;accountId?:string;aiToken?:string},mediaId:string,expectedHash:string){
 if(!/^\d+$/.test(mediaId))throw Error('Identificador de áudio inválido.');
 const auth={Authorization:`Bearer ${cfg.metaToken}`};
 const meta=await fetch(`https://graph.facebook.com/v23.0/${mediaId}?phone_number_id=${encodeURIComponent(cfg.phoneNumberId||'')}`,{headers:auth,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!meta.ok)throw Error(`Consulta do áudio WhatsApp HTTP ${meta.status}`);
 const data=await meta.json() as any;
 if(data.id!==mediaId||typeof data.file_size!=='number'||data.file_size>maxBytes||!/^audio\//.test(data.mime_type||''))throw Error('Áudio inválido ou acima de 10 MB.');
 const download=await fetch(mediaUrl(data.url),{headers:auth,redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!download.ok)throw Error(`Download do áudio HTTP ${download.status}`);
 const bytes=await readLimited(download);
 if(!bytes.length||createHash('sha256').update(bytes).digest('base64')!==expectedHash)throw Error('O áudio recebido não corresponde à mensagem.');
 const r=await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/ai/run/@cf/openai/whisper-large-v3-turbo`,{method:'POST',headers:{Authorization:`Bearer ${cfg.aiToken}`,'Content-Type':'application/json'},body:JSON.stringify({audio:bytes.toString('base64'),task:'transcribe',language:'pt',vad_filter:true}),signal:AbortSignal.timeout(50000)});
 if(!r.ok)throw Error(`Transcrição Cloudflare HTTP ${r.status}`);
 const out=await r.json() as any;const text=out.result?.text;
 if(!out.success||typeof text!=='string'||!text.trim())throw Error('Não foi possível entender o áudio. Envie sua pergunta por texto.');
 if(text.length>2000)throw Error('Áudio longo demais. Envie uma pergunta mais curta.');
 return text.trim();
}
