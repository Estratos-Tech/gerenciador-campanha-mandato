import {Query} from './whatsapp-query';

const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

/** Delivery is controlled by the user's words, never by an inferred report format. */
export function applyDeliveryPreference(query:Query,question:string):Query {
 const text=normalize(question);
 const inline=/\b(?:por aqui|aqui mesmo|na conversa|no chat|no proprio whatsapp|pelo whatsapp|em mensagem|sem arquivo|sem anexo)\b/.test(text)
  || /\bnao\s+(?:(?:quero|preciso|mande|envie|gere|enviar|gerar|um|uma|o|a)\s+)*(?:arquivo|anexo|txt|pdf)\b/.test(text);
 const file=/\b(?:arquivo|anexo|txt|download|baixar|exportar|exporte)\b/.test(text);
 const {format,...rest}=query;
 return file&&!inline?{...rest,format:'txt'}:rest;
}

/** A bare report request refers to the existing consultation, retaining its scope. */
export function reportContinuation(question:string,previous:Query|null):Query|null {
 if(!previous)return null;
 const text=normalize(question).replace(/[?!.,]/g,' ').replace(/\s+/g,' ').trim();
 if(!/\brelatorio\b/.test(text))return null;
 const remainder=text.replace(/\b(?:por favor|por aqui|aqui mesmo|em portugues|na conversa|no chat|sem arquivo|sem anexo|desse resultado|dessa consulta|sobre isso|e|me|mande|manda|envie|envia|quero|preciso|pode|poderia|gerar|gere|fazer|faz|dar|de|do|da|um|o|esse|este|desse|deste|relatorio|completo|detalhado|agora|mesmo)\b/g,'').trim();
 if(remainder)return null;
 const {offset,...query}=previous;
 return applyDeliveryPreference(query,question);
}
