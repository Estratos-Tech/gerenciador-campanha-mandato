import { firebaseEnvironments } from './firebase-environments.mjs';

export function assistantWhatsAppWebhookUrl(projectId) {
  if (!Object.values(firebaseEnvironments).some(target => target.projectId === projectId)) {
    throw new Error('A registered Firebase project is required for the WhatsApp webhook.');
  }
  return `https://southamerica-east1-${projectId}.cloudfunctions.net/assistantWhatsAppWebhook`;
}
