'use client';
import { useState } from 'react';
import { requestResearch } from '@/lib/research-api';
import { topicNewsRequest } from '@/lib/official-source-contract.js';
import { MandateWebNews } from './mandate-web-news';

export function TopicNewsSearch({ tenantId }: { tenantId: string }) {
  const [topic, setTopic] = useState('');
  return <section className="space-y-5"><label className="grid gap-2 rounded-2xl border bg-card p-5 text-sm font-semibold">Tema para pesquisar nas notícias<input className="min-h-11 rounded-xl border bg-background px-3 py-2 text-foreground placeholder:text-muted-foreground" value={topic} maxLength={200} onChange={event => setTopic(event.target.value)} placeholder="Digite um tema de sua escolha" /></label><MandateWebNews freshOnly name={topic.trim()} tenantId={tenantId} publicQuery={async data => ({ data: await requestResearch(topicNewsRequest(tenantId, topic, data.start, data.end)) })} /></section>;
}
