/** Server-only exception for the explicit HML Functions emulator; remote runtimes require attestation. */
export function mandatoAppCheckRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  return !(env.FUNCTIONS_EMULATOR === 'true' &&
    env.GCLOUD_PROJECT === 'campanha-ulissis-lima-hml' &&
    env.GOOGLE_CLOUD_PROJECT === 'campanha-ulissis-lima-hml');
}
