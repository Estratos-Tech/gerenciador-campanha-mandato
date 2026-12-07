import { useEffect, useId, useRef, useState } from "react";
import { Landmark, LoaderCircle, RefreshCw } from "lucide-react";
import { SemanticText } from "@/components/prime/semantic-text";
import { Button } from "@/components/ui/button";
import { money } from "@/lib/mandato-budget-design";
import { houseFailure, officialHouseLink, validHousePosition, type HousePosition, type HouseSource } from "@/lib/mandato-house-design";
const percent = (value: number) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value)}%`;
const date = (value: string | null | undefined) => value ? `${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value))} · Brasília` : "Não disponível";
export function HousePositionPanel({ source, year, onDenied }: { source: HouseSource; year: number; onDenied: () => void }) {
  const [data, setData] = useState<HousePosition | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [refresh, setRefresh] = useState(0), [simulation, setSimulation] = useState(false);
  const generation = useRef(0), denied = useRef(onDenied), simulationId = useId();
  denied.current = onDenied;
  useEffect(() => {
    const request = ++generation.current; setData(null); setError(""); setLoading(true); setSimulation(false);
    source.housePosition({ action: "housePosition", year }).then(value => {
      if (request !== generation.current) return;
      if (!validHousePosition(value, year)) throw new Error("Invalid house projection");
      setData(value);
    }).catch(value => {
      if (request !== generation.current) return;
      const failure = houseFailure(value);
      if (failure.denied) denied.current();
      else setError(failure.message);
    }).finally(() => { if (request === generation.current) setLoading(false); });
    return () => { ++generation.current; };
  }, [source, year, refresh]);
  return <section className="mp-console-panel mp-budget-section mp-house" aria-labelledby={`${simulationId}-title`}>
    <header><div><p className="mp-eyebrow"><Landmark aria-hidden="true" />Câmara dos Deputados</p><h2 id={`${simulationId}-title`}>Sua posição na Câmara</h2></div><p>Execução RP6 do exercício vigente: pago no exercício mais restos pagos, sobre a composição atual conciliada da Câmara.</p></header>
    {loading && <p className="mp-inline-progress" role="status"><LoaderCircle className="mp-spinner" />Consultando comparação da Câmara…</p>}
    {error && <p className="mp-console-error" role="alert">{error}</p>}
    {!loading && !data && <Button className="mp-console-secondary" onClick={() => setRefresh(n => n + 1)}><RefreshCw />Tentar comparação novamente</Button>}
    {data?.status === "unavailable" && <div className="mp-house-unavailable"><h3 data-mp-tone={data.currentExecution ? "attention" : "neutral"}>Comparação indisponível</h3><p>{data.currentExecution ? "A cota, a posição temporal ou o universo comparável não estão confirmados. Não é possível atribuir posição ou média com segurança." : `O exercício ${data.year} não é a execução vigente (${data.executionYear}). A composição atual não representa uma Câmara histórica.`}</p><p className="mp-field-hint">Consulta em {date(data.checkedAt)}. Ausência de comparação não indica execução zero.</p><Button className="mp-console-secondary" onClick={() => setRefresh(n => n + 1)}>Consultar comparação novamente</Button></div>}
    {data?.status === "available" && <>
      <div className="mp-house-grid"><div className="mp-house-rank"><SemanticText tone="information">Posição publicada</SemanticText><SemanticText as="strong" tone="information">{data.rank}º</SemanticText><span>entre {data.totalDeputies} deputados conciliados</span><small>Empates compartilham a mesma posição.</small></div>
        <dl className="mp-house-values"><div><dt>Execução da sua cota RP6</dt><dd data-mp-tone="information">{percent(data.paidPercentage!)}</dd><SemanticText as="small" tone="confirmed">Cota confirmada: {money(data.quota)}</SemanticText></div><div><dt>Média paga na Câmara</dt><dd>{money(data.houseAveragePaid)}</dd><small>Valores em reais no universo conciliado</small></div><div><dt>Média paga na UF · {data.state}</dt><dd>{money(data.stateAveragePaid)}</dd><small>Mesmos critérios da média nacional</small></div></dl></div>
      <p className="mp-field-hint mp-house-method">Percentuais médios da Câmara e da UF indisponíveis sem cotas individuais dos pares. A sua cota não é aplicada aos demais deputados. Esta comparação tem posição temporal própria, separada do resumo acima.</p>
      <div className="mp-house-dates"><p><SemanticText as="strong" tone="information">Arquivo comparativo publicado em</SemanticText><span>{date(data.sourcePublishedAt)}</span></p><p><SemanticText as="strong" tone="information">Retrato da sua cota gerado em</SemanticText><span>{date(data.quotaGeneratedAt)}</span></p></div>
      <Button className="mp-console-secondary" aria-expanded={simulation} aria-controls={simulationId} onClick={() => setSimulation(value => !value)}>{simulation ? "Ocultar simulação" : "Ver simulação de pagamento"}</Button>
      {simulation && data.scenario && <section id={simulationId} className="mp-house-simulation" aria-label="Simulação hipotética de pagamento"><p className="mp-eyebrow" data-mp-tone="simulation">Simulação hipotética</p><h3 data-mp-tone="simulation">Se o saldo empenhado fosse pago</h3><dl><div><dt>Pagamento adicional hipotético</dt><dd data-mp-tone="simulation">{money(data.scenario.additionalPaid)}</dd></div><div><dt>Pago projetado</dt><dd data-mp-tone="simulation">{money(data.scenario.projectedPaid)}</dd></div><div><dt>Posição simulada</dt><dd data-mp-tone="simulation">{data.scenario.rank}º</dd></div></dl><p>Este cenário não altera a posição publicada, não grava dados e não prevê pagamento.</p></section>}
      <details className="mp-house-provenance"><summary>Fontes e critérios da comparação</summary><p>Universo: {data.universe!.matched} de {data.universe!.expected} deputados da composição atual, com correspondência exata e unívoca de nome no arquivo oficial. {data.universe!.excludedAuthors} autores fora desse universo foram excluídos.</p><p>Composição consultada em {date(data.provenance!.chamber.checkedAt)}. Comparação consultada em {date(data.checkedAt)}.</p><a href={officialHouseLink(data.provenance!.archive.url, "archive")!} target="_blank" rel="noreferrer">Arquivo RP6 · Portal da Transparência</a>{data.provenance!.chamber.urls.map((url, index) => <a key={url} href={officialHouseLink(url, "chamber")!} target="_blank" rel="noreferrer">Composição da Câmara · página {index + 1}</a>)}<dl><div><dt>Versão do arquivo comparativo · ETag</dt><dd><code>{data.provenance!.archive.etag}</code></dd></div><div><dt>SHA-256 do arquivo comparativo</dt><dd><code>{data.provenance!.archive.memberHash}</code></dd></div><div><dt>SHA-256 da composição</dt><dd><code>{data.provenance!.chamber.sha256}</code></dd></div></dl></details>
    </>}
  </section>;
}
