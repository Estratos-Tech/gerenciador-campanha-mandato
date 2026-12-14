import environments from './firebase-environments.json';
import { hostingerSender, sendHostingerEmail } from './hostinger-email';
import { integrationCredentialParam, integrationSecretValue } from './integration-credentials';

export const platformInvitationPassword = integrationCredentialParam('MANDATE_ALERT_SMTP_PASSWORD');
import {renderInvitationEmail} from './account-email-templates';
export {renderInvitationEmail} from './account-email-templates';

export function invitationEmailOrigins(project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT) {
  const environment = Object.values(environments).find(row => row.projectId === project);
  const origins = environment?.hostingSites.flatMap(site => [`https://${site}.web.app`, `https://${site}.firebaseapp.com`]) ?? [];
  if (project === environments.homologacao.projectId)
    origins.push('http://127.0.0.1:5173', 'http://localhost:5173');
  return origins;
}

export async function deliverPlatformEmail(recipient: string, subject: string, html: string) {
  let password: string;
  const sender = hostingerSender();
  try {
    password = await integrationSecretValue(platformInvitationPassword);
    if (!password || !sender) throw Error();
  } catch {
    throw Object.assign(new Error('Configuração de e-mail indisponível.'), { beforeSmtp: true, code: 'EMAIL_CONFIGURATION_UNAVAILABLE' });
  }
  return sendHostingerEmail({from:sender!.from,to:recipient,password,subject,html});
}

export async function deliverPlatformInvitation(recipient: string, url: string, cabinet?: string) {
  return deliverPlatformEmail(recipient,'Convite de ativação do gabinete — Mandato Prime',renderInvitationEmail(url,recipient,cabinet));
}
