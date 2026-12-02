import { HttpsError } from 'firebase-functions/v2/https';

/** Retirement boundary: never loads a profile, creates a queue or sends a message. */
export async function rejectRetiredResearch(request: { auth?: unknown }): Promise<never> {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  throw new HttpsError('failed-precondition', 'O monitor horário, os boletins e o histórico de pesquisa foram substituídos por consultas sob demanda na área de pesquisa.');
}
