export const runtimeRecoveryNotice = 'A conexão com o servidor foi restabelecida. A operação anterior não foi repetida. Revise os campos e tente novamente.';

/** Only retire the previous operator-session error after a fresh state request succeeds. */
export function recoverRuntimeAuthenticationMessage(current: string): string {
  return /A sessão Google do backend precisa ser renovada pelo operador\.\s*Reautentique a mesma conta CLI e reinicie este ambiente\.\s*Referência: [a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\./i.test(current)
    ? runtimeRecoveryNotice : current;
}
