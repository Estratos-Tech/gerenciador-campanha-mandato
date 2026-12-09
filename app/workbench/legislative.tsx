import { useEffect, useState } from "react";
import { Plus, FileText, Radar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SemanticText } from "@/components/prime/semantic-text";
import {
  Hero,
  Empty,
  Pager,
  useCursor,
  useResource,
  ResourceState,
  WorkModal,
  useOperation,
  OperationState,
} from "@/components/prime/contract-workspace";
import {
  draftStatuses,
  validDraft,
  validMonitor,
  page,
  object,
  integer,
  text,
  hasGrant,
  displayDate,
  type Draft,
  type Monitor,
  type ContractSource,
  type WorkbenchScope,
  type Wire,
} from "@/lib/mandato-workbench";
const notice =
  "Minuta interna. Não confirma protocolo, publicação ou autoria de proposição oficial.";
export function DraftsPage({ source, scope }: { source: ContractSource; scope: WorkbenchScope }) {
  const cursor = useCursor(),
    [status, setStatus] = useState(""),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<{ id: string; origin: HTMLElement } | null>(null);
  const canWrite = hasGrant(scope, "legislativo.minutas.write");
  const resource = useResource(
    () =>
      source.request("legislative", {
        version: 1,
        action: "listDrafts",
        limit: 20,
        ...(status ? { status } : {}),
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Draft[]; nextAfterId: string | null } => page(v, validDraft),
    [source, status, cursor.afterId, refresh],
  );
  return (
    <>
      <Hero
        eyebrow="Legislativo · Minutas internas"
        title="Ideias com memória."
        action={
          canWrite &&
          !resource.denied && (
            <Button
              className="mp-console-primary"
              onClick={(e) => setSelected({ id: "new", origin: e.currentTarget })}
            >
              <Plus />
              Nova minuta
            </Button>
          )
        }
      >
        Escreva, revise e preserve cada versão. O trabalho interno permanece separado da produção
        oficial.
      </Hero>
      <div className="mp-work-toolbar">
        <label className="mp-console-field">
          Estado interno
          <select
            aria-label="Filtrar minutas"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              cursor.reset();
            }}
          >
            <option value="">Todos os estados</option>
            {Object.entries(draftStatuses).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <div className="mp-work-grid">
            {resource.data.items.map((d) => (
              <article className="mp-console-panel mp-work-card" key={d.id}>
                <FileText />
                <SemanticText
                  tone={
                    d.status === "ready"
                      ? "confirmed"
                      : d.status === "review"
                        ? "attention"
                        : "neutral"
                  }
                >
                  {draftStatuses[d.status]}
                </SemanticText>
                <h2>{d.title}</h2>
                <p>
                  Revisão {d.revision} · {displayDate(d.updatedAt)}
                </p>
                <div className="mp-work-actions">
                  <Button
                    className="mp-console-secondary"
                    onClick={(e) => setSelected({ id: d.id, origin: e.currentTarget })}
                  >
                    Abrir minuta
                  </Button>
                </div>
              </article>
            ))}
          </div>
          {resource.data.items.length === 0 && (
            <Empty title="Nenhuma minuta nesta página">
              Escolha outro estado ou inicie um novo rascunho interno.
            </Empty>
          )}
          <Pager
            {...cursor}
            next={resource.data.nextAfterId}
            onNext={() => cursor.next(resource.data!.nextAfterId!)}
            onBack={cursor.previous}
            label="minutas"
          />
        </>
      )}
      {selected && !resource.denied && (
        <WorkModal
          title={selected.id === "new" ? "Nova minuta" : "Minuta interna"}
          description={notice}
          origin={selected.origin}
          onClose={() => {
            setSelected(null);
            setRefresh((x) => x + 1);
          }}
        >
          <DraftEditor key={selected.id} source={source} id={selected.id} canWrite={canWrite} />
        </WorkModal>
      )}
    </>
  );
}
function DraftEditor({
  source,
  id,
  canWrite,
}: {
  source: ContractSource;
  id: string;
  canWrite: boolean;
}) {
  const resource = useResource(
    () =>
      id === "new"
        ? Promise.resolve(null)
        : source.request("legislative", { version: 1, action: "getDraft", draftId: id }),
    (v): v is Draft | null => v === null || (validDraft(v) && typeof v.body === "string"),
    [source, id],
  );
  return (
    <>
      <ResourceState {...resource} />
      {!resource.loading && !resource.error && (
        <DraftForm
          key={resource.data?.revision ?? 0}
          source={source}
          original={resource.data}
          canWrite={canWrite && !resource.denied}
        />
      )}
    </>
  );
}
function DraftForm({
  source,
  original,
  canWrite,
}: {
  source: ContractSource;
  original: Draft | null;
  canWrite: boolean;
}) {
  const [id] = useState(() => original?.id ?? crypto.randomUUID()),
    [title, setTitle] = useState(original?.title ?? ""),
    [body, setBody] = useState(original?.body ?? ""),
    [status, setStatus] = useState<Draft["status"]>(original?.status ?? "draft"),
    [revision, setRevision] = useState(original?.revision ?? 0),
    [researchId, setResearch] = useState(original?.researchId ?? ""),
    [evidenceText, setEvidence] = useState(original?.evidenceIds.join(", ") ?? ""),
    [referenceError, setReferenceError] = useState(""),
    [history, setHistory] = useState<Draft[]>([]),
    [before, setBefore] = useState<number | null>(null),
    [historyError, setHistoryError] = useState(""),
    [historyLoading, setHistoryLoading] = useState(false),
    [shown, setShown] = useState<Draft | null>(null),
    [showHistory, setShowHistory] = useState(false);
  const operation = useOperation(source, "legislative", (r) => {
    if (r.resourceId !== id || r.kind !== "INTERNAL_DRAFT" || !integer(r.revision))
      throw Error("Receipt mismatch");
    setRevision(r.revision);
    setHistory([]);
    setShowHistory(false);
  });
  async function versions(more = false) {
    setHistoryError("");
    setHistoryLoading(true);
    try {
      const v = await source.request("legislative", {
        version: 1,
        action: "listDraftVersions",
        draftId: id,
        limit: 20,
        ...(more && before ? { beforeRevision: before } : {}),
      });
      if (
        !object(v) ||
        v.version !== 1 ||
        !Array.isArray(v.items) ||
        v.items.length > 20 ||
        !v.items.every((x) => validDraft(x) && x.id === id && typeof x.body === "string") ||
        !(
          v.nextBeforeRevision === null ||
          (integer(v.nextBeforeRevision) && v.nextBeforeRevision > 0)
        )
      )
        throw Error();
      setHistory((h) => (more ? [...h, ...(v.items as Draft[])] : (v.items as Draft[])));
      setBefore(v.nextBeforeRevision as number | null);
      setShowHistory(true);
    } catch {
      setHistoryError("Histórico indisponível. Nenhuma versão foi substituída.");
    } finally {
      setHistoryLoading(false);
    }
  }
  if (operation.denied)
    return (
      <Empty title="Acesso revogado">
        Feche esta janela e entre novamente no contexto autorizado.
      </Empty>
    );
  return (
    <>
      <form
        className="mp-work-form"
        onSubmit={(e) => {
          e.preventDefault();
          const evidenceIds = evidenceText.split(/[\s,]+/).filter(Boolean);
          setReferenceError("");
          if (
            (researchId && !/^[A-Za-z0-9_-]{1,128}$/.test(researchId)) ||
            evidenceIds.length > 30 ||
            new Set(evidenceIds).size !== evidenceIds.length ||
            evidenceIds.some((id) => !/^[-\w]{1,100}$/.test(id)) ||
            (evidenceIds.length && !researchId)
          ) {
            setReferenceError("Informe uma pesquisa salva e até 30 referências distintas dela.");
            return;
          }
          operation.run({
            action: "saveDraft",
            draftId: id,
            expectedRevision: revision,
            title: title.trim(),
            body: body.trim(),
            status,
            ...(researchId ? { researchId, evidenceIds } : {}),
          });
        }}
      >
        <fieldset disabled={!canWrite || operation.locked} className="mp-work-form">
          <label>
            Título da minuta
            <Input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Texto da minuta
            <textarea
              aria-label="Texto da minuta"
              required
              maxLength={50000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <small>{body.length.toLocaleString("pt-BR")} / 50.000 caracteres</small>
          </label>
          <label>
            Estado da minuta
            <select value={status} onChange={(e) => setStatus(e.target.value as Draft["status"])}>
              {Object.entries(draftStatuses).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>Referências de uma pesquisa salva · opcional</summary>
            <label>
              Identificador da pesquisa salva
              <Input
                maxLength={128}
                value={researchId}
                onChange={(e) => setResearch(e.target.value.trim())}
              />
            </label>
            <label>
              IDs das evidências da pesquisa
              <Input
                value={evidenceText}
                maxLength={3030}
                onChange={(e) => setEvidence(e.target.value)}
              />
            </label>
            <p className="mp-field-hint">
              As referências precisam pertencer à pesquisa deste gabinete. O servidor valida o
              vínculo; não são aceitos documentos externos. Na prévia: synthetic-research,
              evidence-1 e evidence-2.
            </p>
          </details>
          {canWrite && (
            <Button
              className="mp-console-primary"
              disabled={!title.trim() || !body.trim() || operation.locked}
              type="submit"
            >
              Salvar versão
            </Button>
          )}
        </fieldset>
        <p className="mp-field-hint">
          Revisão atual: {revision}. “Pronta internamente” não indica protocolo. Conteúdo tratado
          como texto, sem executar marcação.
        </p>
        {original?.researchId && (
          <p>
            Pesquisa vinculada: {original.researchId} · {original.evidenceIds.length} referências
            preservadas.
          </p>
        )}
      </form>
      {referenceError && <p role="alert">{referenceError}</p>}
      <OperationState operation={operation} />
      {revision > 0 && (
        <section className="mp-work-section">
          <h2>Histórico imutável</h2>
          <Button
            className="mp-console-secondary"
            disabled={historyLoading || operation.busy}
            onClick={() => versions()}
          >
            Ver versões
          </Button>
          {historyError && <p role="alert">{historyError}</p>}
          {showHistory && (
            <>
              <ol className="mp-work-timeline">
                {history.map((v) => (
                  <li key={v.revision}>
                    <strong>
                      Versão {v.revision} · {draftStatuses[v.status]}
                    </strong>
                    <p>{displayDate(v.updatedAt)}</p>
                    <Button className="mp-console-secondary" onClick={() => setShown(v)}>
                      Ler versão {v.revision}
                    </Button>
                  </li>
                ))}
              </ol>
              {before && (
                <Button disabled={historyLoading} onClick={() => versions(true)}>
                  Carregar versões anteriores
                </Button>
              )}
            </>
          )}
          {shown && (
            <article>
              <h3>
                Versão {shown.revision}: {shown.title}
              </h3>
              <p className="mp-work-prose">{shown.body}</p>
              <Button onClick={() => setShown(null)}>Ocultar versão</Button>
            </article>
          )}
        </section>
      )}
    </>
  );
}
export function MonitorsPage({ source, scope }: { source: ContractSource; scope: WorkbenchScope }) {
  const cursor = useCursor(),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<{ id: string; origin: HTMLElement } | null>(null);
  const manage = hasGrant(scope, "legislativo.monitores.manage");
  const resource = useResource(
    () =>
      source.request("legislative", {
        version: 1,
        action: "listMonitors",
        limit: 20,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Monitor[]; nextAfterId: string | null } => page(v, validMonitor),
    [source, cursor.afterId, refresh],
  );
  return (
    <>
      <Hero
        eyebrow="Legislativo · Monitoramento temático"
        title="Os temas que merecem atenção."
        action={
          manage &&
          !resource.denied && (
            <Button
              className="mp-console-primary"
              onClick={(e) => setSelected({ id: "new", origin: e.currentTarget })}
            >
              <Plus />
              Novo monitor
            </Button>
          )
        }
      >
        Consultas por palavras-chave, com linha de base por fonte. Sem confundir pesquisa temática
        com autoria ou relatoria.
      </Hero>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <div className="mp-work-grid">
            {resource.data.items.map((m) => (
              <article className="mp-console-panel mp-work-card" key={m.id}>
                <Radar />
                <h2>{m.topic}</h2>
                <SemanticText tone={m.enabled ? "information" : "neutral"}>
                  {m.enabled ? "Habilitado" : "Desabilitado"} · revisão {m.revision}
                </SemanticText>
                <p>Última consulta: {displayDate(m.lastRunAt)}</p>
                <Button
                  className="mp-console-secondary"
                  onClick={(e) => setSelected({ id: m.id, origin: e.currentTarget })}
                >
                  Abrir monitor
                </Button>
              </article>
            ))}
          </div>
          {!resource.data.items.length && (
            <Empty title="Nenhum monitor nesta página">
              Crie um tema para acompanhar mudanças futuras.
            </Empty>
          )}
          <Pager
            {...cursor}
            next={resource.data.nextAfterId}
            onNext={() => cursor.next(resource.data!.nextAfterId!)}
            onBack={cursor.previous}
            label="monitores"
          />
        </>
      )}
      {selected && !resource.denied && (
        <WorkModal
          title="Monitor temático"
          description="A primeira consulta completa estabelece a linha de base sem alertas retroativos. Eventos são internos, sem envio por e-mail ou WhatsApp."
          origin={selected.origin}
          onClose={() => {
            setSelected(null);
            setRefresh((x) => x + 1);
          }}
        >
          <MonitorEditor id={selected.id} source={source} manage={manage} />
        </WorkModal>
      )}
    </>
  );
}
function MonitorEditor({
  id,
  source,
  manage,
}: {
  id: string;
  source: ContractSource;
  manage: boolean;
}) {
  const resource = useResource(
    () =>
      id === "new"
        ? Promise.resolve(null)
        : source.request("legislative", { version: 1, action: "getMonitor", monitorId: id }),
    (v): v is Monitor | null => v === null || validMonitor(v),
    [source, id],
  );
  return (
    <>
      <ResourceState {...resource} />
      {!resource.loading && !resource.error && (
        <MonitorForm
          key={resource.data?.revision ?? 0}
          original={resource.data}
          source={source}
          manage={manage}
          reload={resource.reload}
        />
      )}
    </>
  );
}
function MonitorForm({
  original,
  source,
  manage,
  reload,
}: {
  original: Monitor | null;
  source: ContractSource;
  manage: boolean;
  reload: () => void;
}) {
  const [id] = useState(() => original?.id ?? crypto.randomUUID()),
    [topic, setTopic] = useState(original?.topic ?? ""),
    [enabled, setEnabled] = useState(original?.enabled ?? true),
    [revision, setRevision] = useState(original?.revision ?? 0),
    [checked, setChecked] = useState(""),
    [cooldown, setCooldown] = useState(false),
    [events, setEvents] = useState<Wire[]>([]),
    [next, setNext] = useState<string | null>(null),
    [eventError, setEventError] = useState("");
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 60000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const operation = useOperation(source, "legislative", (r) => {
    if (r.resourceId !== id || !integer(r.revision)) throw Error();
    setRevision(r.revision);
    if ("events" in r) {
      setChecked(
        `Consulta: ${r.status === "partial" ? "cobertura parcial" : "fontes consultadas"} · ${r.events} eventos internos. Ausência no recorte não confirma inexistência.`,
      );
      setCooldown(true);
    } else setChecked("Configuração salva. A linha de base foi reiniciada.");
  });
  async function readEvents(more = false) {
    try {
      const v = await source.request("legislative", {
        version: 1,
        action: "listMonitorEvents",
        monitorId: id,
        limit: 20,
        ...(more && next ? { afterId: next } : {}),
      });
      if (
        !page(
          v,
          (r): r is Wire =>
            object(r) &&
            text(r.id, 100) &&
            text(r.topic, 150) &&
            integer(r.configRevision) &&
            object(r.record) &&
            text(r.record.title, 600),
        )
      )
        throw Error();
      setEvents((old) => (more ? [...old, ...v.items] : v.items));
      setNext(v.nextAfterId);
      setEventError("");
    } catch {
      setEventError("Eventos indisponíveis. Não há confirmação de ausência de mudanças.");
    }
  }
  if (operation.denied)
    return <Empty title="Acesso revogado">O conteúdo do monitor foi removido.</Empty>;
  return (
    <>
      <form
        className="mp-work-form"
        onSubmit={(e) => {
          e.preventDefault();
          operation.run({
            action: "saveMonitor",
            monitorId: id,
            expectedRevision: revision,
            topic: topic.trim(),
            enabled,
          });
        }}
      >
        <fieldset className="mp-work-form" disabled={!manage || operation.locked}>
          <label>
            Tema monitorado
            <Input
              minLength={3}
              maxLength={150}
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Monitor habilitado
          </label>
          {manage && (
            <Button className="mp-console-primary" type="submit" disabled={topic.trim().length < 3}>
              Salvar monitor
            </Button>
          )}
        </fieldset>
      </form>
      <OperationState operation={operation} />
      {checked && <p role="status">{checked}</p>}
      {revision > 0 && (
        <>
          <div className="mp-work-actions">
            {manage && (
              <Button
                className="mp-console-secondary"
                disabled={operation.locked || !enabled || cooldown}
                onClick={() =>
                  operation.run({ action: "runMonitor", monitorId: id, expectedRevision: revision })
                }
              >
                Consultar tema agora
              </Button>
            )}
            <Button className="mp-console-secondary" onClick={() => readEvents()}>
              Ver alterações do tema
            </Button>
            <Button className="mp-console-secondary" onClick={reload}>
              Atualizar situação
            </Button>
          </div>
          {cooldown && (
            <p className="mp-field-hint">
              Consulta concluída. Aguarde um minuto antes de outra coleta; reabra o monitor para
              atualizar sua situação.
            </p>
          )}
          {original && (
            <>
              <p>
                Agenda:{" "}
                {original.schedule?.state === "scheduled"
                  ? "Agendada"
                  : original.schedule?.state === "disabled"
                    ? "Desabilitada"
                    : "Não configurada"}{" "}
                · próxima consulta: {displayDate(original.schedule?.nextRunAt)}.
              </p>
              <p className="mp-field-hint">
                Agendamento depende da ativação do backend. Limite de 100 proposições por fonte;
                cobertura parcial não atualiza a confirmação anterior. Ausência na consulta não gera
                exclusão.
              </p>
              {original.lastSources.map((s) => (
                <p key={s.source}>
                  {s.source === "camara" ? "Câmara" : "Senado"} ·{" "}
                  {s.status === "ok"
                    ? "consulta completa"
                    : s.status === "error"
                      ? "fonte com erro"
                      : "recorte parcial"}{" "}
                  · {s.retained} retidos
                </p>
              ))}
            </>
          )}
          {eventError && <p role="alert">{eventError}</p>}
          <ol className="mp-work-timeline">
            {events.map((e) => (
              <li key={String(e.id)}>
                <strong>{String((e.record as Wire).title)}</strong>
                <p>
                  Tema “{String(e.topic)}” · revisão {String(e.configRevision)} ·{" "}
                  {displayDate(String(e.createdAt))}
                </p>
                <p>
                  Alteração interna observada. Evidência:{" "}
                  {String(e.evidenceRunId ?? "não informada")}.
                </p>
              </li>
            ))}
          </ol>
          {next && <Button onClick={() => readEvents(true)}>Mais alterações</Button>}
        </>
      )}
    </>
  );
}
