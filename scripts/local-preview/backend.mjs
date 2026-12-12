import { build } from 'esbuild';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

export async function buildReadOnlyBackend(root) {
  const output = resolve(root, `functions/node_modules/.cache/mandato-preview-readonly-${process.pid}.cjs`);
  await build({
    stdin: { contents: `export { createChatAuthorization } from './functions/src/chat-authorization'; export { readMandatoAuthorization } from './functions/src/mandato-authorization'; export { readWorkspaceInternalRecords, readClientElectionResults } from './functions/src/chat-internal-records'; export { readChatBudgetFromStore } from './functions/src/chat-budget-read'; export { projectRecord } from './functions/src/whatsapp-assistant-core'; export { withOfficialSourceRead } from './functions/src/official-source-read-context'; export { createReadChat } from './functions/src/chat-engine'; export { createChatDataReader } from './functions/src/chat-read-data'; export { createGeminiChatModel } from './functions/src/chat-gemini'; export { webNewsQuery } from './functions/src/mandate-web-news'; export { contentQuery } from './functions/src/mandate-content'; export { buildLegislativeSources, legislativeStateSourceId } from './functions/src/legislative-monitor-sources'; export { createResearchSources } from './functions/src/official-source-runtime'; export { matchExpressions, occurrenceIdFor } from './functions/src/legislative-monitor-core'; export { createOfficialSourceSearch } from './functions/src/official-source-search'; export { searchLegislativePropositions, readLegislativeProposition } from './functions/src/legislative-tracking';`, resolveDir: root, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', outfile: output,
    plugins: [{ name: 'forbid-persistence', setup(builder) {
      builder.onResolve({ filter: /(?:^|\/)mandato-platform-support$/ }, () => ({ path: 'support', namespace: 'read-only' }));
      builder.onResolve({ filter: /(?:^|\/)tse-proposal-archive$/ }, () => ({ path: 'archive', namespace: 'read-only' }));
      builder.onResolve({ filter: /^firebase-functions\/v2\/https$/ }, () => ({ path: 'error', namespace: 'read-only' }));
      builder.onResolve({ filter: /^firebase-admin(?:\/|$)/ }, () => { throw Error('Firebase Admin proibido no backend da prévia.'); });
      builder.onLoad({ filter: /.*/, namespace: 'read-only' }, args => ({ contents: args.path === 'support' ? `export const readMandatoSupportSession=()=>{throw Error('Sessão de suporte indisponível na prévia local.');};` : args.path === 'error'
        ? `export class HttpsError extends Error { constructor(code,message,details){super(message);this.code=code;this.details=details;} }`
        : `const blocked=()=>{throw Error('Arquivo persistente indisponível: somente leitura.');}; export const archiveCandidates=blocked,archiveProposals=blocked,savePublicProposal=blocked;` }));
    } }],
  });
  const require = createRequire(import.meta.url);
  delete require.cache[require.resolve(output)];
  return require(output);
}
