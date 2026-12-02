import { createInlabsClient, type InlabsCredentials } from './inlabs-client';
import { createInlabsSource } from './legislative-monitor-inlabs';
import { buildLegislativeSources, legislativeStateSourceId } from './legislative-monitor-sources';
import { collectExecutiveSpSource } from './legislative-monitor-executive-sp';

const ufs = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

/** Operator configuration stays outside the research payload and is read only when needed. */
export function createResearchSources(options: {
  getInlabsCredentials?: () => Promise<InlabsCredentials | undefined>;
  fetcher?: typeof fetch;
} = {}) {
  const client = createInlabsClient({
    getCredentials: options.getInlabsCredentials || (async () => {
      const email = process.env.INLABS_EMAIL;
      const password = process.env.INLABS_PASSWORD;
      return email && password ? { email, password } : undefined;
    }),
    fetcher: options.fetcher,
  });
  const inlabs = createInlabsSource(client);
  return {
    sources: buildLegislativeSources(ufs).sources.map(source => source.id === 'dou' ? inlabs
      : source.id === 'executivo-sp' ? { id: source.id, collect: (input: Parameters<typeof collectExecutiveSpSource>[0]) => collectExecutiveSpSource(input, options.fetcher || fetch,
        { enableOcr: true, maxOcrPages: 8, includeRawEvidence: false, maxAttachmentBytes: 24_000_000, maxEventBodyCharacters: 20_000_000 }) }
        : source),
    sourceUfs: Object.fromEntries(ufs.map(uf => [legislativeStateSourceId(uf), uf])),
    clearInlabsSession: () => client.clearSession(),
    // Trusted in-process diagnostic; never serialized by the research Callable.
    inspectInlabsIndex: (date: string) => client.readIndex(date),
  };
}
