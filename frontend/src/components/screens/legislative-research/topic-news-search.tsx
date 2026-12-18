'use client';
import { useState } from 'react';
import { requestResearch } from './research-api';
import { topicNewsRequest } from './official-source-contract.js';
import { MandateWebNews } from './mandate-web-news';

export function TopicNewsSearch({ tenantId, initialTopic = '' }: { tenantId: string; initialTopic?: string }) {
  const [topic, setTopic] = useState(initialTopic);
  return <section className="legislative-topic-news space-y-4"><label className="legislative-surface grid gap-2 p-4 text-label-sm font-semibold">Tema para pesquisar nas notícias<input className="min-h-11 rounded-xl border bg-light-surface dark:bg-dark-surface px-3 py-2 text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:text-dark-on-surface-variant" value={topic} maxLength={200} onChange={event => setTopic(event.target.value)} placeholder="Digite um tema de sua escolha" /></label><MandateWebNews freshOnly name={topic.trim()} tenantId={tenantId} publicQuery={async data => ({ data: await requestResearch(topicNewsRequest(tenantId, topic, data.start, data.end)) })} /></section>;
}
