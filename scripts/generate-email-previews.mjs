import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {renderAlertEmail}=require('../functions/lib/alert-email-template');
const {renderInvitationEmail,renderAccountConfirmationEmail,renderDeliveryTestEmail}=require('../functions/lib/account-email-templates');
const samples=JSON.parse(readFileSync(new URL('./fixtures/email-template-samples.json',import.meta.url),'utf8'));
const html=Object.fromEntries(Object.entries(samples).map(([id,d])=>[id,
  id==='delivery-test'?renderDeliveryTestEmail():
  id==='onboarding'?renderInvitationEmail(d.link[1],d.fields[1][1],d.fields[0][1]):
  id==='account-confirmation'?renderAccountConfirmationEmail(d.link[1],d.fields[0][1]):
  renderAlertEmail({...d,fields:d.fields?.map(([label,value,accent])=>({label,value,accent})),link:d.link?{label:d.link[0],url:d.link[1]}:undefined})]));
const path=new URL('../docs/email-templates-preview.html',import.meta.url);
let page=readFileSync(path,'utf8');
page=page.replace(/<script>[\s\S]*?<\/script>/,`<script>\nconst templates=${JSON.stringify(html).replace(/</g,'\\u003c')};\nconst select=document.getElementById('template'),frame=document.getElementById('email');\nfunction show(){frame.srcdoc=templates[select.value];}\nselect.addEventListener('change',show);show();\n</script>`);
page=page.replace('Convite e confirmação são modelos visuais; ainda não estão conectados a envios do sistema.','Os exemplos usam o mesmo renderizador dos e-mails enviados pelo sistema.').replace('modelos de onboarding em proposta','templates integrados ao envio');
writeFileSync(path,page);
