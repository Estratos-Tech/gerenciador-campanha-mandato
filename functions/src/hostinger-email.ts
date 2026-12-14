import nodemailer from 'nodemailer';
import environments from './firebase-environments.json';

const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function hostingerMailbox(from:string):string|null {
  const value=from.trim();
  if(!value||/[\r\n]/.test(value)||value.length>254)return null;
  const mailbox=value.match(/<([^<>]+)>$/)?.[1]||value;
  return emailPattern.test(mailbox)?mailbox.toLowerCase():null;
}

export function hostingerSender(from=process.env.MANDATE_ALERT_EMAIL_FROM??(
  Object.values(environments).find(environment=>environment.projectId===
    (process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT))?.alertEmailFrom||'')){
  const mailbox=hostingerMailbox(from);
  return mailbox?{from:from.trim(),mailbox}:null;
}

export async function sendHostingerEmail(input:{from:string;to:string;subject:string;html:string;password:string},
  transportFactory:typeof nodemailer.createTransport=nodemailer.createTransport):Promise<string>{
  const sender=hostingerSender(input.from);
  if(!sender||!emailPattern.test(input.to)||!input.password)throw Object.assign(new Error('Configuração SMTP da Hostinger incompleta.'),{code:'EINVAL',beforeSmtp:true});
  const transport=transportFactory({host:'smtp.hostinger.com',port:465,secure:true,
    auth:{user:sender.mailbox,pass:input.password},connectionTimeout:20_000,greetingTimeout:20_000,socketTimeout:20_000});
  try{
    const result=await transport.sendMail({from:sender.from,to:input.to,subject:input.subject,html:input.html});
    if(!result.accepted?.some(address=>address.toLowerCase()===input.to.toLowerCase()))
      throw Object.assign(new Error('O SMTP da Hostinger recusou o destinatário.'),{code:'EENVELOPE'});
    return result.messageId||'';
  }finally{transport.close();}
}
