import { MapPin, Sparkles, Database } from "lucide-react";
import { Metric, Tag, Unavailable } from "./layout";
import { briefBudget, presentMetric } from "./presentation";
import { budgetLabels, budgetKeys } from "../../lib/mandato-budget-design";
import { EventPicker } from "./event-picker";
import { useState } from "react";
import { Button } from "./ui";
import { Input } from "./ui";
import { SemanticText } from "./ui";
import { Hero, Empty, useResource, ResourceState, useOperation, OperationState } from "./ui";
import {
  object,
  text,
  date,
  uuid,
  hasGrant,
  failure,
  safeDownloadUrl,
  displayDate,
  type ContractSource,
  type WorkbenchScope,
  type Wire,
} from "../../lib/mandato-workbench";
function validBrief(v: unknown): v is Wire {
  return (
    object(v) &&
    v.version === 1 &&
    v.kind === "FACTUAL_BRIEF" &&
    v.generator === "DETERMINISTIC_V1" &&
    text(v.body, 600000) &&
    object(v.facts) &&
    Array.isArray(v.questions) &&
    v.questions.every((q) => text(q, 2000)) &&
    v.actionsExecuted === false &&
    text(v.notice, 2000)
  );
}
const hex = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export function BriefsPage({
  source,
  scope,
  coach = false,
  territorial = false,
}: {
  source: ContractSource;
  scope: WorkbenchScope;
  coach?: boolean;
  territorial?: boolean;
}) {
  const [years, setYears] = useState<number[]>([scope.years[0]]),
    [uf, setUf] = useState(""),
    [municipality, setMunicipality] = useState(""),
    [eventIds, setEvents] = useState(""),
    [includeLegislative, setLegislative] = useState(false),
    [relation, setRelation] = useState("author"),
    [page, setPage] = useState(1),
    [focus, setFocus] = useState("all"),
    [selection, setSelection] = useState<Wire | null>(null),
    [applied, setApplied] = useState<Wire | null>(null),
    [error, setError] = useState("");
  const config = {
    kind: territorial ? "territorial" : "executive",
    years: [...years].sort(),
    ...(uf ? { uf } : {}),
    ...(municipality ? { municipality } : {}),
    ...(eventIds ? { eventIds: eventIds.split(/[\s,]+/).filter(Boolean) } : {}),
    ...(includeLegislative ? { legislative: [{ year: years[0], relation, page }] } : {}),
  };
  const operation = useOperation(
    source,
    "coach",
    (r) => {
      if (!validCoach(r, years)) throw Error();
      setSelection(r);
    },
    "inspect",
  );
  const filters = (
    <form
      className={`sp-console-panel sp-report-filters ${coach ? "sp-coach-filters" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        const ids = eventIds.split(/[\s,]+/).filter(Boolean);
        if (
          !years.length ||
          (territorial && !uf) ||
          (municipality && !uf) ||
          (uf && !/^[A-Z]{2}$/.test(uf)) ||
          ids.length > 10 ||
          !ids.every(uuid) ||
          new Set(ids).size !== ids.length
        ) {
          setError(
            "Escolha exercícios autorizados, UF válida e até dez eventos distintos. Município exige UF.",
          );
          return;
        }
        if (coach) {
          setSelection(null);
          operation.run({
            action: "generate",
            years: [...years].sort(),
            ...(uf ? { uf } : {}),
            ...(municipality ? { municipality } : {}),
            focus,
          });
        } else setApplied({ ...config });
      }}
    >
      <fieldset disabled={coach && operation.locked} className="sp-report-filter-grid">
        <div className="sp-console-field">
          Período
          <details className="sp-period-select">
            <summary>{years.length ? years.join(", ") : "Escolha os exercícios"}</summary>
            <div className="sp-work-checkboxes" role="group" aria-label="Exercícios do resumo">
              {scope.years.map((y) => (
                <label key={y}>
                  <input
                    type="checkbox"
                    checked={years.includes(y)}
                    onChange={(e) =>
                      setYears((v) => (e.target.checked ? [...v, y] : v.filter((n) => n !== y)))
                    }
                  />
                  {y}
                </label>
              ))}
            </div>
          </details>
        </div>
        <label className="sp-console-field">
          {territorial ? "UF · obrigatória" : "UF · opcional"}
          <select
            className="sp-native-field"
            aria-label="UF do recorte"
            value={uf}
            required={territorial}
            onChange={(e) => {
              setUf(e.target.value);
              if (!e.target.value) setMunicipality("");
            }}
          >
            <option value="">{territorial ? "Selecione a UF" : "Todas do recorte"}</option>
            {"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO"
              .split(" ")
              .map((v) => (
                <option key={v}>{v}</option>
              ))}
          </select>
        </label>
        <label className="sp-console-field">
          Município
          <Input
            value={municipality}
            maxLength={120}
            disabled={!uf}
            placeholder={uf ? "Nome canônico do município" : "Selecione a UF"}
            onChange={(e) => setMunicipality(e.target.value)}
          />
        </label>
        {coach && (
          <label className="sp-console-field">
            Foco da conferência
            <select
              className="sp-native-field"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            >
              <option value="all">Cobertura e execução</option>
              <option value="coverage">Cobertura</option>
              <option value="execution">Etapas da execução</option>
            </select>
          </label>
        )}
        <Button
          className="sp-console-primary"
          type="submit"
          aria-label={coach ? "Priorizar perguntas" : "Gerar resumo factual"}
          disabled={!years.length || (coach && operation.locked)}
        >
          {coach ? "Priorizar perguntas" : "Aplicar recorte"}
        </Button>
      </fieldset>
      {!coach && (
        <details className="sp-report-options">
          <summary>Eventos & produção legislativa · opções do recorte</summary>
          <div className="sp-work-form">
            {hasGrant(scope, "politica.eventos.read") && (
              <div>
                <h3>Eventos autorizados</h3>
                <EventPicker source={source} value={eventIds} onChange={setEvents} multiple />
              </div>
            )}
            {hasGrant(scope, "legislativo.proposicoes.read") && (
              <div className="sp-stack">
                <label className="sp-picker-option">
                  <input
                    type="checkbox"
                    checked={includeLegislative}
                    onChange={(e) => setLegislative(e.target.checked)}
                  />
                  Incluir produção oficial já consultada
                </label>
                {includeLegislative && (
                  <>
                    <label>
                      Vínculo legislativo
                      <select value={relation} onChange={(e) => setRelation(e.target.value)}>
                        <option value="author">Autoria</option>
                        <option value="rapporteur">Relatoria</option>
                      </select>
                    </label>
                    <label>
                      Página legislativa
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={page}
                        onChange={(e) => setPage(Number(e.target.value))}
                      />
                    </label>
                    <small>
                      Usa o cache do primeiro exercício selecionado. Cache ausente não confirma
                      ausência de proposições.
                    </small>
                  </>
                )}
              </div>
            )}
          </div>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
  return (
    <>
      <Hero
        eyebrow="Estratégia e resultados"
        title={
          coach
            ? "AI Mandato Coach · Conferência Factual"
            : territorial
              ? "Resumo Territorial & Briefing da Visita"
              : "Retrospectiva & Relatórios Configuráveis"
        }
        action={
          !coach && !territorial ? (
            <div className="sp-work-tabs">
              <Button aria-pressed>Relatório Executivo</Button>
              <Button
                disabled
                title="Retrospectiva visual exige dados próprios de entregas e acervo"
              >
                Retrospectiva Visual
              </Button>
            </div>
          ) : undefined
        }
      >
        {coach
          ? "Perguntas com referências rastreáveis para revisar cobertura e execução."
          : territorial
            ? "Prepare a visita com fatos do recorte territorial, fontes e pontos de conferência."
            : "Consolide o recorte autorizado, mantendo execução financeira, registros internos e cobertura separados."}
      </Hero>
      {coach ? (
        <div className="sp-coach-layout">
          <section className="sp-stack">
            {filters}
            <Unavailable title="Contexto autorizado">
              O Coach prioriza perguntas de conferência. Não executa ações nem gera projeções de
              ranking ou respostas livres.
            </Unavailable>
          </section>
          <aside className="sp-coach-panel">
            <header>
              <Sparkles aria-hidden="true" />
              <div>
                <h2>AI Mandato Coach</h2>
                <small>Conferência de fatos & fontes</small>
              </div>
              <Tag>Sem ações automáticas</Tag>
            </header>
            <div className="sp-stack">
              <OperationState operation={operation} />
              {selection && !operation.denied ? (
                <CoachResult result={selection} />
              ) : (
                <>
                  <h3>Pontos de Conferência</h3>
                  {[
                    "Cobertura e posição das fontes",
                    "Etapas financeiras preservadas",
                    "Referências para revisão humana",
                  ].map((t) => (
                    <div key={t} className="sp-coach-topic">
                      <Database aria-hidden="true" />
                      {t}
                    </div>
                  ))}
                  <p className="sp-field-hint">
                    Escolha o recorte para consultar as perguntas disponíveis.
                  </p>
                </>
              )}
            </div>
          </aside>
        </div>
      ) : (
        <>
          {filters}
          {applied && JSON.stringify(applied) !== JSON.stringify(config) && (
            <Tag tone="attention">Recorte alterado · aplique para atualizar o material</Tag>
          )}
          {applied ? (
            <BriefResult
              key={JSON.stringify(applied)}
              source={source}
              scope={scope}
              config={applied}
            />
          ) : (
            <BriefPresentation data={null} config={config} />
          )}
        </>
      )}
    </>
  );
}
function BriefPresentation({ data, config }: { data: Wire | null; config: Wire }) {
  const facts = data?.facts,
    budget = briefBudget(facts),
    territorial = config.kind === "territorial",
    citations = Array.isArray(budget.citations) ? budget.citations.filter(object) : [],
    metrics = Array.isArray(budget.metrics)
      ? budget.metrics.filter(
          (m): m is Wire => object(m) && budgetKeys.includes(m.key as (typeof budgetKeys)[number]),
        )
      : [];
  const questions = Array.isArray(data?.questions)
    ? (data.questions.filter((q) => typeof q === "string") as string[])
    : [];
  const displayFacts = (
    <>
      <div className="sp-subhead">
        <h2>
          {territorial
            ? `${config.municipality ?? config.uf} — Briefing da Visita`
            : "Resumo factual"}
        </h2>
        <Tag tone="attention">{data ? "Recorte consultado" : "Aguardando recorte"}</Tag>
      </div>
      {data ? (
        <>
          <p className="sp-work-prose">{String(data.body)}</p>
          <References facts={object(facts) ? facts : {}} />
        </>
      ) : (
        <div className="sp-brief-empty">
          <MapPin aria-hidden="true" />
          <h3>
            {territorial ? "Defina a localidade da visita" : "Selecione o período do relatório"}
          </h3>
          <p>
            Aplique o recorte para consultar fatos e posição das fontes. Ausência de dados não será
            apresentada como zero.
          </p>
        </div>
      )}
    </>
  );
  if (territorial)
    return (
      <div className="sp-territory-layout">
        <section className="sp-console-panel sp-stack">
          {displayFacts}
          <Unavailable title="Lideranças locais e entregas">
            Este briefing C09 não fornece carômetro local ou confirmação de entrega física.
          </Unavailable>
        </section>
        <aside className="sp-console-panel sp-stack">
          <div className="sp-subhead">
            <h2>Roteiro de Conferência Factual</h2>
            <Tag>Revisão humana</Tag>
          </div>
          <div className="sp-reference-chips">
            <span>Fontes do recorte:</span>
            {citations.length ? (
              citations.map((c) => <Tag key={String(c.id)}>{String(c.id)}</Tag>)
            ) : (
              <Tag>Não consultadas</Tag>
            )}
          </div>
          {questions.length ? (
            questions.map((q, i) => (
              <article className="sp-conference-point" key={i}>
                <strong>Ponto de conferência</strong>
                <p>{q}</p>
              </article>
            ))
          ) : (
            <p className="sp-field-hint">
              As perguntas disponíveis serão apresentadas com suas referências, quando fornecidas
              pelo contrato.
            </p>
          )}
          <Unavailable title="Rascunho de discurso">
            Geração livre de discurso ainda não está disponível. O briefing contém somente material
            factual autorizado.
          </Unavailable>
        </aside>
      </div>
    );
  return (
    <div className="sp-stack">
      <div className="sp-report-kpis">
        {["budget", "committed", "settled", "paid"].map((key) => {
          const m = presentMetric(budget, key);
          return (
            <Metric key={key} label={budgetLabels[key]} value={m.value}>
              {data ? m.label : "Recorte ainda não consultado"}
            </Metric>
          );
        })}
      </div>
      <section className="sp-console-panel sp-stack">
        <div className="sp-table-wrap">
          <table className="sp-table">
            <caption>
              Etapas financeiras do recorte autorizado · pagamento publicado não comprova crédito
              bancário.
            </caption>
            <thead>
              <tr>
                <th>Etapa</th>
                <th>Valor informado</th>
                <th>Cobertura</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => {
                const p = presentMetric(budget, String(m.key));
                return (
                  <tr key={String(m.key)}>
                    <td>{budgetLabels[String(m.key)] ?? String(m.key)}</td>
                    <td>{p.value}</td>
                    <td>
                      <Tag>{p.label}</Tag>
                    </td>
                  </tr>
                );
              })}
              {!metrics.length && (
                <tr>
                  <td colSpan={3}>
                    {data
                      ? "Não há métricas informadas neste recorte. Consulte a cobertura e as referências abaixo."
                      : "Aplique os filtros para consultar o recorte."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {data && (
        <section className="sp-console-panel sp-stack">
          {displayFacts}
          <p className="sp-field-hint">{String(data.notice)}</p>
        </section>
      )}
    </div>
  );
}
function validCoach(v: unknown, years: number[]): v is Wire {
  return (
    object(v) &&
    v.version === 1 &&
    v.status === "completed" &&
    ["MODEL_ASSISTED", "DETERMINISTIC_INSUFFICIENT_CONTEXT"].includes(String(v.selection)) &&
    v.actionsExecuted === false &&
    Array.isArray(v.years) &&
    JSON.stringify([...v.years].sort()) === JSON.stringify([...years].sort()) &&
    Array.isArray(v.questions) &&
    v.questions.length <= 64 &&
    v.questions.every(
      (q) => object(q) && text(q.id, 200) && text(q.question, 2000) && Array.isArray(q.citationIds),
    ) &&
    Array.isArray(v.citations) &&
    date(v.generatedAt) &&
    hex(v.sourceContentHash) &&
    text(v.notice, 2000)
  );
}
function CoachResult({ result }: { result: Wire }) {
  return (
    <section className="sp-console-panel sp-work-section">
      <h2>Perguntas para conferência</h2>
      <SemanticText tone={result.selection === "MODEL_ASSISTED" ? "simulation" : "attention"}>
        {result.selection === "MODEL_ASSISTED"
          ? "Priorização de IDs assistida por modelo"
          : "Contexto insuficiente · sem chamada ao modelo"}
      </SemanticText>
      <p>{String(result.notice)}</p>
      <p>
        Exercícios: {(result.years as number[]).join(", ")} · posição:{" "}
        {displayDate(String(result.generatedAt))} · nenhuma ação executada.
      </p>
      <ol className="sp-work-timeline">
        {(result.questions as Wire[]).map((q) => (
          <li key={String(q.id)}>
            <p>{String(q.question)}</p>
            <small>Referências: {(q.citationIds as string[]).join(", ") || "Indisponíveis"}</small>
          </li>
        ))}
      </ol>
      <p>{String(result.additionalQuestions)} outras perguntas candidatas não priorizadas.</p>
      <References facts={{ budget: { citations: result.citations } }} />
    </section>
  );
}
function BriefResult({
  source,
  scope,
  config,
}: {
  source: ContractSource;
  scope: WorkbenchScope;
  config: Wire;
}) {
  const resource = useResource(
      () => source.request("briefs", { version: 1, action: "getBrief", config }),
      validBrief,
      [source, JSON.stringify(config)],
    ),
    [reportId, setReport] = useState<string | null>(null);
  const operation = useOperation(source, "briefs", (r) => {
    if (!hex(r.reportId)) throw Error();
    setReport(String(r.reportId));
  });
  if (resource.denied || operation.denied)
    return <Empty title="Acesso revogado">O resumo e o relatório foram removidos.</Empty>;
  return (
    <>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <BriefPresentation data={resource.data} config={config} />
          {hasGrant(scope, "orcamento.relatorios.export") && (
            <div className="sp-report-save">
              <Button
                className="sp-console-primary"
                disabled={operation.locked || !!reportId}
                onClick={() => operation.run({ action: "createReport", config })}
              >
                Salvar relatório imutável
              </Button>
              <OperationState operation={operation} />
            </div>
          )}
        </>
      )}
      {reportId && <SavedReport source={source} id={reportId} />}
    </>
  );
}
function References({ facts }: { facts: Wire }) {
  const budget = object(facts.budget) ? facts.budget : {};
  const citations = Array.isArray(budget.citations) ? budget.citations : [];
  return (
    <details>
      <summary>Fontes, posição e cobertura</summary>
      {citations.map((c, i) =>
        object(c) ? (
          <p className="sp-work-prose" key={i}>
            [{String(c.id)}] · {String(c.year ?? "")} · posição{" "}
            {displayDate(typeof c.generatedAt === "string" ? c.generatedAt : null)} ·{" "}
            {c.status === "unavailable"
              ? "Fonte indisponível"
              : String(c.status ?? "Cobertura indicada no resumo")}{" "}
            · hash{" "}
            {object(c.evidence) ? String(c.evidence.contentHash ?? "Indisponível") : "Indisponível"}
          </p>
        ) : null,
      )}
      {!citations.length && <p>Referências indisponíveis. Valores ausentes não são zero.</p>}
    </details>
  );
}
function SavedReport({ source, id }: { source: ContractSource; id: string }) {
  const resource = useResource(
      () => source.request("briefs", { version: 1, action: "getReport", reportId: id }),
      (v): v is Wire => validBrief(v) && v.reportId === id && date(v.createdAt) && object(v.config),
      [source, id],
    ),
    [format, setFormat] = useState("txt"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [denied, setDenied] = useState(false),
    [job, setJob] = useState<Wire | null>(null),
    [pending, setPending] = useState<string | null>(null),
    [jobFormat, setJobFormat] = useState(""),
    [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  async function download() {
    setBusy(true);
    setMessage("");
    try {
      const v = await source.request("briefs", {
        version: 1,
        action: "exportReport",
        reportId: id,
        format,
      });
      if (
        !object(v) ||
        v.version !== 1 ||
        v.reportId !== id ||
        !text(v.base64, 8 * 1024 * 1024) ||
        !hex(v.sha256) ||
        !hex(v.sourceContentHash) ||
        v.filename !== `relatorio-${id}.${format}` ||
        v.mime !==
          (
            {
              txt: "text/plain; charset=utf-8",
              json: "application/json; charset=utf-8",
              pdf: "application/pdf",
            } as Wire
          )[format]
      )
        throw Error();
      const bytes = Uint8Array.from(atob(v.base64), (c) => c.charCodeAt(0));
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
        .map((x) => x.toString(16).padStart(2, "0"))
        .join("");
      if (digest !== v.sha256) throw Error();
      const url = URL.createObjectURL(new Blob([bytes], { type: String(v.mime) })),
        a = document.createElement("a");
      a.href = url;
      a.download = String(v.filename);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Arquivo verificado e disponibilizado. O hash não é assinatura digital.");
    } catch (e) {
      const f = failure(e);
      setMessage(f.message);
      setDenied(f.denied);
    } finally {
      setBusy(false);
    }
  }
  async function queue(action = "createExport") {
    setBusy(true);
    setLink(null);
    let operationId = pending;
    try {
      let input: Wire;
      if (action === "createExport") {
        operationId = crypto.randomUUID();
        setPending(operationId);
        setJobFormat(format);
        input = { reportId: id, format, operationId };
      } else
        input =
          action === "inspectExportOperation" ? { operationId: pending } : { jobId: job?.jobId };
      const v = await source.request("exports", { version: 1, action, ...input });
      if (action === "getExportDownload") {
        if (
          !object(v) ||
          v.version !== 1 ||
          v.jobId !== job?.jobId ||
          !safeDownloadUrl(v.url) ||
          typeof v.expiresAt !== "string" ||
          !date(v.expiresAt) ||
          Date.parse(v.expiresAt) <= Date.now() ||
          Date.parse(v.expiresAt) > Date.now() + 61000
        )
          throw Error();
        setLink({ url: safeDownloadUrl(v.url)!, expiresAt: v.expiresAt });
      } else if (object(v) && v.state === "unknown") {
        setMessage(
          "Exportação ainda desconhecida. Consulte a mesma operação; não será criada outra fila.",
        );
      } else {
        if (
          !object(v) ||
          v.version !== 1 ||
          v.reportId !== id ||
          !hex(v.jobId) ||
          !["queued", "processing", "completed", "failed", "cancelled", "expired"].includes(
            String(v.state),
          ) ||
          v.format !== (action === "createExport" ? format : (job?.format ?? jobFormat))
        )
          throw Error();
        setJob(v);
        setPending(null);
        setMessage("Situação da exportação atualizada.");
      }
    } catch (e) {
      const f = failure(e);
      setMessage(f.message);
      setDenied(f.denied);
      if (!f.ambiguous) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  if (resource.denied || denied)
    return (
      <Empty title="Exportação protegida">
        Acesso revogado. Nenhum novo arquivo será fornecido.
      </Empty>
    );
  return (
    <section className="sp-console-panel sp-work-section">
      <h2>Relatório salvo</h2>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <p>
            Criado em {displayDate(String(resource.data.createdAt))}. A posição histórica não muda
            com novas consultas.
          </p>
          <details>
            <summary>Ler versão salva</summary>
            <p className="sp-work-prose">{String(resource.data.body)}</p>
          </details>
          <div className="sp-work-toolbar">
            <label className="sp-console-field">
              Formato de exportação
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                disabled={busy || !!pending}
              >
                <option value="txt">Texto TXT</option>
                <option value="json">Memória estruturada JSON</option>
                <option value="pdf">Documento PDF</option>
              </select>
            </label>
            <Button className="sp-console-primary" disabled={busy} onClick={download}>
              Baixar relatório
            </Button>
            <Button
              className="sp-console-secondary"
              disabled={
                busy || !!pending || (!!job && ["queued", "processing"].includes(String(job.state)))
              }
              onClick={() => queue()}
            >
              Preparar arquivo em segundo plano
            </Button>
          </div>
          {pending && (
            <Button disabled={busy} onClick={() => queue("inspectExportOperation")}>
              Consultar exportação pendente
            </Button>
          )}
          {job && (
            <>
              <p>
                Arquivo:{" "}
                {
                  (
                    {
                      queued: "na fila",
                      processing: "em preparação",
                      completed: "concluído",
                      failed: "falhou",
                      cancelled: "cancelado",
                      expired: "expirado",
                    } as Record<string, string>
                  )[String(job.state)]
                }{" "}
                · {String(job.attempts)} tentativas · validade {displayDate(String(job.expiresAt))}.
              </p>
              <div className="sp-work-actions">
                <Button disabled={busy} onClick={() => queue("getExport")}>
                  Atualizar exportação
                </Button>
                {!["cancelled", "expired"].includes(String(job.state)) && (
                  <Button disabled={busy} onClick={() => queue("cancelExport")}>
                    Cancelar exportação
                  </Button>
                )}
                {job.state === "completed" && (
                  <Button disabled={busy} onClick={() => queue("getExportDownload")}>
                    Solicitar download temporário
                  </Button>
                )}
              </div>
            </>
          )}
          {link && (
            <a
              className="sp-work-link"
              href={link.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                if (Date.now() >= Date.parse(link.expiresAt)) {
                  e.preventDefault();
                  setLink(null);
                }
              }}
            >
              Baixar arquivo privado · vence {displayDate(link.expiresAt)}
            </a>
          )}
          <p role="status">{message}</p>
          <p className="sp-field-hint">
            Sem URL pública permanente. Autorizações são revalidadas em cada leitura. Cancelar
            impede novos links; um arquivo já baixado permanece offline.
          </p>
        </>
      )}
    </section>
  );
}
