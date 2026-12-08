import { useEffect, useState } from 'react';
import { Button, Card, Icon, StitchPageLoading } from '../components/stitch/components';
import { createStitchTestBudgetSource } from '../app/stitch-test/budget-source';
import { money } from '../lib/mandato-budget-design';
import { houseFailure, officialHouseLink, validHousePosition, type HousePosition } from '../lib/mandato-house-design';

const source = createStitchTestBudgetSource();
const currency = (value: number | null) => money(value);
const percent = (value: number | null) => value === null ? 'Indisponível' : `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value)}%`;
const date = (value: string | null) => value ? `${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value))} · Brasília` : 'Não disponível';

export function StitchHousePosition({ onDenied }: { onDenied: () => void }) {
  const [year, setYear] = useState(2026);
  const [data, setData] = useState<HousePosition | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showSimulation, setShowSimulation] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setData(null); setShowSimulation(false);
    source.housePosition({ action: 'housePosition', year }).then(value => {
      if (!validHousePosition(value, year)) throw new Error('Invalid house position');
      if (active) setData(value);
    }).catch(reason => {
      if (!active) return;
      const failure = houseFailure(reason);
      if (failure.denied) onDenied(); else setError(failure.message);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year, retry, onDenied]);
  const available = data?.status === 'available';
  const archiveUrl = data?.provenance && officialHouseLink(data.provenance.archive.url, 'archive');
  if (loading) return <StitchPageLoading label="Consultando comparação da Câmara…"/>;
  return <div className="grid gap-5">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Orçamento · Execução RP6</p><h1 className="font-headline text-display-lg mt-2">Sua posição na Câmara</h1><p className="text-body-md mt-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">Comparação da execução publicada da sua cota com a composição atual da Câmara.</p></div><label className="text-label-lg">Exercício<select className="stitch-input mt-1" value={year} onChange={event => setYear(Number(event.target.value))}><option value={2026}>2026</option><option value={2025}>2025</option></select></label></header>
    {error && <Card title="Comparação indisponível"><p role="alert">{error}</p><Button className="mt-4" onClick={() => setRetry(value => value + 1)}>Tentar novamente</Button></Card>}
    {data?.status === 'unavailable' && <Card title="Comparação indisponível"><p>{data.currentExecution ? 'A cota, a posição temporal ou o universo comparável não estão confirmados. Não é possível atribuir posição ou média com segurança.' : `O exercício ${data.year} não é a execução vigente (${data.executionYear}). A composição atual não representa uma Câmara histórica.`}</p><p className="text-body-sm mt-3">Consulta em {date(data.checkedAt)}. Ausência de comparação não indica execução zero.</p><Button className="mt-4" variant="secondary" onClick={() => setRetry(value => value + 1)}>Consultar comparação novamente</Button></Card>}
    {available && data && <>
      <div className="grid lg:grid-cols-3 gap-5"><Card title="Posição publicada"><p className="font-headline text-display-lg tabular-nums">{data.rank}º</p><p className="text-body-md mt-2">entre {data.totalDeputies} deputados conciliados · {data.state}</p><p className="text-body-sm mt-3">Empates compartilham a mesma posição.</p></Card><div className="lg:col-span-2"><Card title="Execução RP6"><div className="grid sm:grid-cols-3 gap-4"><div><p className="text-label-sm">Sua cota executada</p><strong className="font-headline text-headline-md">{percent(data.paidPercentage)}</strong><p className="text-body-sm">Cota confirmada: {currency(data.quota)}</p></div><div><p className="text-label-sm">Média paga na Câmara</p><strong className="font-headline text-title-md">{currency(data.houseAveragePaid)}</strong><p className="text-body-sm">Valores em reais no universo conciliado</p></div><div><p className="text-label-sm">Média paga na UF · {data.state}</p><strong className="font-headline text-title-md">{currency(data.stateAveragePaid)}</strong><p className="text-body-sm">Mesmos critérios da média nacional</p></div></div></Card></div></div>
      <p className="stitch-panel rounded-lg p-4 text-body-sm">Percentuais médios da Câmara e da UF indisponíveis sem cotas individuais dos pares. A sua cota não é aplicada aos demais deputados. Esta comparação tem posição temporal própria, separada do resumo executivo.</p>
      <div className="grid md:grid-cols-2 gap-5"><Card title="Atualização das fontes"><p><strong>Arquivo comparativo publicado em:</strong> {date(data.sourcePublishedAt)}</p><p className="mt-2"><strong>Retrato da sua cota gerado em:</strong> {date(data.quotaGeneratedAt ?? null)}</p><p className="mt-2"><strong>Consulta desta posição:</strong> {date(data.checkedAt)}</p></Card><Card title="Simulação hipotética"><p>Veja o cenário em que o saldo empenhado fosse pago. A simulação não altera a posição publicada, não grava dados e não prevê pagamento.</p><Button variant="secondary" className="mt-4" aria-expanded={showSimulation} onClick={() => setShowSimulation(value => !value)}><Icon name={showSimulation ? 'visibility_off' : 'science'}/>{showSimulation ? 'Ocultar simulação' : 'Ver simulação de pagamento'}</Button>{showSimulation && data.scenario && <div className="mt-5 grid gap-3" aria-label="Simulação hipotética de pagamento"><p className="text-label-sm">SIMULAÇÃO · NÃO É POSIÇÃO PUBLICADA</p><p><strong>Pagamento adicional hipotético:</strong> {currency(data.scenario.additionalPaid)}</p><p><strong>Pago projetado:</strong> {currency(data.scenario.projectedPaid)}</p><p><strong>Posição simulada:</strong> {data.scenario.rank}º</p></div>}</Card></div>
      <details className="stitch-panel rounded-lg p-5"><summary className="font-headline text-title-md cursor-pointer">Fontes e critérios da comparação</summary><div className="mt-4 grid gap-3 text-body-sm"><p>Universo: {data.universe?.matched} de {data.universe?.expected} deputados da composição atual, com correspondência exata e unívoca de nome no arquivo oficial. {data.universe?.excludedAuthors} autores fora desse universo foram excluídos.</p><p>Composição consultada em {date(data.provenance?.chamber.checkedAt ?? null)}.</p>{archiveUrl && <a className="underline text-light-primary dark:text-dark-primary" href={archiveUrl} target="_blank" rel="noreferrer">Arquivo RP6 · Portal da Transparência</a>}{data.provenance?.chamber.urls.map((url, index) => { const safeUrl = officialHouseLink(url, 'chamber'); return safeUrl ? <a key={url} className="underline text-light-primary dark:text-dark-primary" href={safeUrl} target="_blank" rel="noreferrer">Composição da Câmara · página {index + 1}</a> : null; })}<p>ETag: <code>{data.provenance?.archive.etag}</code></p><p>SHA-256 RP6: <code>{data.provenance?.archive.memberHash}</code></p><p>SHA-256 da composição: <code>{data.provenance?.chamber.sha256}</code></p></div></details>
      <p className="text-label-sm text-light-outline dark:text-dark-outline">Prévia TEST com dados sintéticos no formato de posição C05. A simulação não é previsão nem publicação oficial.</p>
    </>}
  </div>;
}
