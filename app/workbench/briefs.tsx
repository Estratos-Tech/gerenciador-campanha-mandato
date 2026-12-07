import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SemanticText } from "@/components/prime/semantic-text";
import {
  Hero,
  Empty,
  useResource,
  ResourceState,
  useOperation,
  OperationState,
} from "@/components/prime/contract-workspace";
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
} from "@/lib/mandato-workbench";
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
}: {
  source: ContractSource;
  scope: WorkbenchScope;
  coach?: boolean;
}) {
  const [years, setYears] = useState<number[]>([scope.years[0]]),
    [kind, setKind] = useState("executive"),
    [uf, setUf] = useState(""),
    [municipality, setMunicipality] = useState(""),
    [eventIds, setEvents] = useState(""),
    [includeLegislative, setLegislative] = useState(false),
    [relation, setRelation] = useState("author"),
    [page, setPage] = useState(1),
    [focus, setFocus] = useState("all"),
    [selection, setSelection] = useState<Wire | null>(null);
  const config = {
    kind,
    years: [...years].sort(),
    ...(uf ? { uf } : {}),
    ...(municipality ? { municipality } : {}),
    ...(eventIds.trim() ? { eventIds: eventIds.split(/[\s,]+/).filter(Boolean) } : {}),
    ...(includeLegislative ? { legislative: [{ year: years[0], relation, page }] } : {}),
  };
  const [applied, setApplied] = useState<Wire | null>(null),
    [formError, setFormError] = useState("");
  const operation = useOperation(
    source,
    "coach",
    (r) => {
      if (!validCoach(r, years)) throw Error();
      setSelection(r);
    },
    "inspect",
  );
  function validConfig() {
    const ids = eventIds.split(/[\s,]+/).filter(Boolean);
    return (
      years.length > 0 &&
      new Set(years).size === years.length &&
      years.every((y) => scope.years.includes(y)) &&
      (!uf || /^[A-Z]{2}$/.test(uf)) &&
      (!municipality || !!uf) &&
      (!(!coach && kind === "territorial") || !!uf) &&
      ids.length <= 10 &&
      ids.every(uuid) &&
      new Set(ids).size === ids.length
    );
  }
  return (
    <>
      <Hero
        eyebrow={`Estratégia e resultados · ${coach ? "Coach" : "Resumos e relatórios"}`}
        title={coach ? "Boas perguntas, melhores decisões." : "Informação pronta para revisão."}
      >
        {coach
          ? "Priorize conferências com referências rastreáveis. O assistente não executa ações nem confirma fatos financeiros."
          : "Gere material factual por exercício ou território, com posição das fontes e limites de cobertura preservados."}
      </Hero>
      <form
        className="mp-console-panel mp-work-section mp-work-form"
        onSubmit={(e) => {
          e.preventDefault();
          setFormError("");
          if (!validConfig()) {
            setFormError(
              "Escolha exercícios autorizados, UF válida e no máximo dez eventos distintos. Município exige UF.",
            );
            return;
          }
          setSelection(null);
          if (coach)
            operation.run({
              action: "generate",
              years: [...years].sort(),
              ...(uf ? { uf } : {}),
              ...(municipality ? { municipality } : {}),
              focus,
            });
          else setApplied({ ...config });
        }}
      >
        <fieldset className="mp-work-form" disabled={coach && operation.locked}>
          <div className="mp-work-checkboxes" role="group" aria-label="Exercícios do resumo">
            {scope.years.map((y) => (
              <label key={y}>
                <input
                  type="checkbox"
                  checked={years.includes(y)}
                  onChange={(e) =>
                    setYears((v) => (e.target.checked ? [...v, y] : v.filter((x) => x !== y)))
                  }
                />
                {y}
              </label>
            ))}
          </div>
          {!coach && (
            <label>
              Tipo de resumo
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="executive">Executivo</option>
                <option value="territorial">Territorial</option>
                <option value="coach">Perguntas factuais de conferência</option>
              </select>
            </label>
          )}
          <label>
            UF do recorte · opcional
            <Input
              value={uf}
              maxLength={2}
              pattern="[A-Z]{2}|"
              onChange={(e) => {
                setUf(e.target.value.toUpperCase());
                if (!e.target.value) setMunicipality("");
              }}
            />
          </label>
          <label>
            Município canônico · exige UF
            <Input
              value={municipality}
              maxLength={120}
              disabled={!uf}
              onChange={(e) => setMunicipality(e.target.value)}
            />
          </label>
          {coach ? (
            <label>
              Foco da conferência
              <select value={focus} onChange={(e) => setFocus(e.target.value)}>
                <option value="all">Cobertura e execução</option>
                <option value="coverage">Cobertura</option>
                <option value="execution">Etapas da execução</option>
              </select>
            </label>
          ) : (
            <>
              {hasGrant(scope, "politica.eventos.read") && (
                <label>
                  Eventos autorizados · IDs opcionais, até 10
                  <Input
                    value={eventIds}
                    maxLength={400}
                    onChange={(e) => setEvents(e.target.value)}
                  />
                </label>
              )}
              {hasGrant(scope, "legislativo.proposicoes.read") && (
                <>
                  <label>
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
                      <p className="mp-field-hint">
                        Usa o cache exato do primeiro exercício selecionado, sem nova coleta. Cache
                        ausente não confirma ausência de proposições.
                      </p>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <Button className="mp-console-primary" type="submit" disabled={!years.length}>
            {coach ? "Priorizar perguntas" : "Gerar resumo factual"}
          </Button>
        </fieldset>
        {formError && <p role="alert">{formError}</p>}
      </form>
      {!coach && applied && JSON.stringify(applied) !== JSON.stringify(config) && (
        <SemanticText as="p" tone="attention">
          Há alterações no recorte ainda não aplicadas. O resumo abaixo preserva a última seleção
          consultada.
        </SemanticText>
      )}
      {coach ? (
        <>
          <OperationState operation={operation} />
          {selection && !operation.denied && <CoachResult result={selection} />}
        </>
      ) : (
        applied && (
          <BriefResult
            key={JSON.stringify(applied)}
            source={source}
            scope={scope}
            config={applied}
          />
        )
      )}
    </>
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
    <section className="mp-console-panel mp-work-section">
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
      <ol className="mp-work-timeline">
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
        <section className="mp-console-panel mp-work-section">
          <h2>Resumo factual</h2>
          <SemanticText tone="information">
            Geração determinística · sem cálculo por IA
          </SemanticText>
          <p className="mp-work-prose">{String(resource.data.body)}</p>
          <References facts={resource.data.facts as Wire} />
          <p className="mp-field-hint">{String(resource.data.notice)}</p>
          {hasGrant(scope, "orcamento.relatorios.export") && (
            <Button
              className="mp-console-primary"
              disabled={operation.locked || !!reportId}
              onClick={() => operation.run({ action: "createReport", config })}
            >
              Salvar relatório imutável
            </Button>
          )}
          <OperationState operation={operation} />
        </section>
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
          <p className="mp-work-prose" key={i}>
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
    <section className="mp-console-panel mp-work-section">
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
            <p className="mp-work-prose">{String(resource.data.body)}</p>
          </details>
          <div className="mp-work-toolbar">
            <label className="mp-console-field">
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
            <Button className="mp-console-primary" disabled={busy} onClick={download}>
              Baixar relatório
            </Button>
            <Button
              className="mp-console-secondary"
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
              <div className="mp-work-actions">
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
              className="mp-work-link"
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
          <p className="mp-field-hint">
            Sem URL pública permanente. Autorizações são revalidadas em cada leitura. Cancelar
            impede novos links; um arquivo já baixado permanece offline.
          </p>
        </>
      )}
    </section>
  );
}
