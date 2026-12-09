import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button, Empty, Pager, ResourceState, useCursor, useResource } from "./ui";
import { failure, object, uuid, type ContractSource, type Wire, type WorkbenchScope } from "../../lib/mandato-workbench";

const fields = ["organization", "accessibility", "information"] as const;
const validStatistics = (value: unknown): value is Record<string, number[]> =>
  object(value) && fields.every(field => Array.isArray(value[field]) && value[field].length === 5 &&
    value[field].every((count: unknown) => Number.isSafeInteger(count) && Number(count) >= 0));
type Survey = { surveyId: string; revision: number; state: "draft" | "open" | "closed";
  responseCount: number; activeResponses: number; statisticsState: "available" | "insufficient_responses";
  statistics: Record<string, number[]> | null;
  template: { version: "event_feedback_v1"; questions: { id: string; text: string }[];
    consent: string; scale: { minLabel: string; maxLabel: string } } };
const validSurvey = (value: unknown): value is Survey => object(value) && value.version === 1 &&
  uuid(value.surveyId) && Number.isSafeInteger(value.revision) && Number(value.revision) > 0 &&
  ["draft", "open", "closed"].includes(String(value.state)) &&
  Number.isSafeInteger(value.responseCount) && Number.isSafeInteger(value.activeResponses) &&
  ["available", "insufficient_responses"].includes(String(value.statisticsState)) &&
  (value.statistics === null || validStatistics(value.statistics)) &&
  object(value.template) && value.template.version === "event_feedback_v1" &&
  Array.isArray(value.template.questions) && value.template.questions.length === 3 &&
  value.template.questions.every((q, index) => object(q) && q.id === fields[index] && typeof q.text === "string") &&
  typeof value.template.consent === "string" && object(value.template.scale);
const validPage = (value: unknown): value is { version: 1; items: Survey[]; nextAfterId: string | null } =>
  object(value) && value.version === 1 && Array.isArray(value.items) && value.items.length <= 20 &&
  value.items.every(validSurvey) && (value.nextAfterId === null || uuid(value.nextAfterId));

/** Fixed C08 feedback for registrations. It never exposes individual answers to the operator. */
export function OperationalSurveys({ eventId, source, scope }: { eventId: string; source: ContractSource; scope: WorkbenchScope }) {
  const surveyCursor = useCursor(), registrationCursor = useCursor(),
    [refresh, setRefresh] = useState(0), [selected, setSelected] = useState<Survey | null>(null),
    [state, setState] = useState<Survey['state']>("draft"), [registrationId, setRegistrationId] = useState(""),
    [message, setMessage] = useState(""), [busy, setBusy] = useState(false),
    [denied, setDenied] = useState(false), [link, setLink] = useState<{ token: string; expiresAt: string } | null>(null);
  const pending = useRef<{ request: Wire; accept: (value: unknown) => void } | null>(null);
  const canRead = !!scope.uid && !!scope.tenantId &&
    scope.permissions.includes("politica.segmentos.read") && scope.permissions.includes("politica.eventos.read");
  const canWrite = canRead && scope.permissions.includes("politica.comunicacao.send");
  const surveys = useResource(() => source.request("surveys", { version: 1, action: "listSurveys", eventId,
    limit: 20, ...(surveyCursor.afterId ? { afterId: surveyCursor.afterId } : {}) }), validPage,
  [source, eventId, surveyCursor.afterId, refresh]);
  const current = surveys.data?.items.find(row => row.surveyId === selected?.surveyId) ?? selected;
  const registrations = useResource(() => source.request("events", { version: 1, action: "listRegistrations", eventId,
    limit: 20, ...(registrationCursor.afterId ? { afterId: registrationCursor.afterId } : {}) }),
  (value): value is { version: 1; items: { id: string; name: string; state: string }[]; nextAfterId: string | null } =>
    object(value) && value.version === 1 && Array.isArray(value.items) && value.items.length <= 20 &&
    value.items.every(item => object(item) && uuid(item.id) && typeof item.name === "string" &&
      ["registered", "withdrawn"].includes(String(item.state))) &&
    (value.nextAfterId === null || uuid(value.nextAfterId)),
  [source, eventId, registrationCursor.afterId]);
  useEffect(() => { setSelected(null); setState("draft"); setRegistrationId(""); setLink(null); }, [eventId]);
  async function execute() {
    const work = pending.current;
    if (!work || busy) return;
    setBusy(true); setMessage("");
    try {
      const result = await source.request("surveys", { version: 1, ...work.request, action: String(work.request.action) });
      work.accept(result);
      pending.current = null;
      setRefresh(value => value + 1);
      setMessage("Operação confirmada. Nenhuma mensagem foi enviada.");
    } catch (error) {
      const state = failure(error);
      setMessage(state.message); setDenied(state.denied);
      if (!state.ambiguous) pending.current = null;
    } finally { setBusy(false); }
  }
  function start(request: Wire, accept: (value: unknown) => void) {
    if (pending.current || busy || denied) return;
    pending.current = { request, accept };
    void execute();
  }
  if (!canRead || surveys.denied || registrations.denied || denied)
    return <Empty title="Acesso revogado">Pesquisas, inscrições e convites foram removidos.</Empty>;
  return <section className="sp-console-panel sp-stack" aria-label="Avaliação operacional do evento">
    <div className="sp-subhead"><h2>Avaliação operacional do evento</h2><span className="sp-badge">C08 · modelo fixo</span></div>
    <p className="sp-field-hint">Três notas sobre organização, acesso e informações. O convite é individual à inscrição; emiti-lo não envia mensagem.</p>
    <ResourceState {...surveys} />
    {surveys.data && <>
      <div className="sp-stack">{surveys.data.items.map(row => <div className="sp-work-row" key={row.surveyId}>
        <span>{row.state === "draft" ? "Rascunho" : row.state === "open" ? "Aberta" : "Encerrada"} · {row.activeResponses} respostas ativas · {row.statisticsState === "available" ? "Estatísticas disponíveis" : "Estatísticas indisponíveis abaixo de cinco respostas"}</span>
        <Button disabled={busy || !!pending.current} onClick={() => { setSelected(row); setState(row.state); setLink(null); }}>Abrir avaliação</Button>
      </div>)}</div>
      {!surveys.data.items.length && <p>Nenhuma avaliação operacional neste evento.</p>}
      <Pager {...surveyCursor} next={surveys.data.nextAfterId}
        onNext={() => surveyCursor.next(surveys.data!.nextAfterId!)} onBack={surveyCursor.previous} label="avaliações" />
    </>}
    {current?.statistics && <section className="sp-stack" aria-label="Resultados agregados da avaliação">
      <h3>Resultados agregados · {current.activeResponses} respostas ativas</h3>
      {current.template.questions.map(question => <p key={question.id}>{question.text}: {current.statistics?.[question.id]?.map((count, index) => `${index + 1}: ${count}`).join(" · ")}</p>)}
    </section>}
    {canWrite && <div className="sp-stack">
      <div className="sp-work-actions"><Button disabled={busy || !!pending.current} onClick={() => { setSelected(null); setState("draft"); setLink(null); }}>Nova avaliação</Button></div>
      <label>Estado da avaliação
        <select value={state} disabled={busy || !!pending.current || selected?.state === "closed"}
          onChange={event => setState(event.target.value as Survey['state'])}>
          <option value="draft" disabled={selected?.state === "open"}>Rascunho</option>
          <option value="open">Aberta</option><option value="closed">Encerrada</option>
        </select>
      </label>
      <Button disabled={busy || !!pending.current || selected?.state === "closed"} onClick={() => {
        const surveyId = selected?.surveyId ?? crypto.randomUUID();
        start({ action: "saveSurvey", eventId, surveyId, operationId: crypto.randomUUID(),
          expectedRevision: selected?.revision ?? 0, state, templateVersion: "event_feedback_v1" }, value => {
          if (!object(value) || value.version !== 1 || value.status !== "completed" ||
            value.surveyId !== surveyId || !Number.isSafeInteger(value.revision)) throw Error("Recibo incompatível");
          setSelected({ ...(selected ?? { surveyId, responseCount: 0, activeResponses: 0, statistics: null,
            statisticsState: "insufficient_responses", template: { version: "event_feedback_v1", questions: [], consent: "", scale: { minLabel: "", maxLabel: "" } } }),
            revision: Number(value.revision), state });
          setLink(null);
        });
      }}>Salvar avaliação</Button>
      {selected?.state === "open" && <>
        <ResourceState {...registrations} />
        <label>Inscrição ativa
          <select value={registrationId} onChange={event => setRegistrationId(event.target.value)}>
            <option value="">Escolha uma inscrição</option>
            {registrations.data?.items.filter(row => row.state === "registered").map(row =>
              <option key={row.id} value={row.id}>{row.name}</option>)}</select>
        </label>
        {registrations.data && <Pager {...registrationCursor} next={registrations.data.nextAfterId}
          onNext={() => registrationCursor.next(registrations.data!.nextAfterId!)} onBack={registrationCursor.previous} label="inscrições" />}
        <Button disabled={!uuid(registrationId) || busy || !!pending.current} onClick={() => start({
          action: "createSurveyInvite", eventId, surveyId: selected.surveyId, registrationId,
          operationId: crypto.randomUUID(), expiresAt: new Date(Date.now() + 86400000).toISOString(),
        }, value => {
          if (!object(value) || value.version !== 1 || value.status !== "completed" ||
            typeof value.token !== "string" || typeof value.expiresAt !== "string") throw Error("Recibo incompatível");
          setLink({ token: value.token, expiresAt: value.expiresAt });
        })}>Emitir convite da avaliação</Button>
      </>}
      {link && <div className="sp-stack"><Link className="sp-work-link" to={`/eventos/avaliacao?token=${encodeURIComponent(link.token)}`}>
        Abrir avaliação pública</Link><span>Validade: {new Date(link.expiresAt).toLocaleString("pt-BR")}</span></div>}
    </div>}
    {message && <p role="status">{message}</p>}
    {pending.current && <Button disabled={busy} onClick={() => void execute()}>Repetir mesma operação</Button>}
  </section>;
}

export function PublicOperationalSurvey({ source, preview = true }: { source: ContractSource; preview?: boolean }) {
  const location = useLocation(), params = new URLSearchParams(location.search),
    token = params.get("token") ?? "", withdrawalLink = params.get("retirada") ?? "";
  useEffect(() => { window.scrollTo(0, 0); }, [token, withdrawalLink]);
  const resource = useResource(() => withdrawalLink ? Promise.resolve(null) : source.request("surveys", {
    version: 1, action: "getPublicSurvey", token }),
  (value): value is Wire | null => value === null || object(value) && value.version === 1 &&
    typeof value.title === "string" && value.identityStatus === "REGISTRATION_CAPABILITY_ONLY" &&
    object(value.template) && value.template.version === "event_feedback_v1" &&
    Array.isArray(value.template.questions) && value.template.questions.length === 3 &&
    value.template.questions.every((q, index) => object(q) && q.id === fields[index] && typeof q.text === "string") &&
    typeof value.template.consent === "string", [source, token, withdrawalLink]);
  const [answers, setAnswers] = useState<Record<string, number>>({ organization: 0, accessibility: 0, information: 0 }),
    [consent, setConsent] = useState(false), [management, setManagement] = useState(withdrawalLink),
    [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false);
  const pending = useRef<Wire | null>(null);
  async function respond() {
    if (busy) return;
    if (!pending.current) pending.current = { version: 1, action: "respond", token,
      answers: { ...answers }, consentVersion: "event_feedback_v1", consent };
    setBusy(true); setMessage("");
    try {
      const value = await source.request("surveys", pending.current as { version: 1; action: string });
      if (!object(value) || value.version !== 1 || !["recorded", "withdrawn"].includes(String(value.status)) ||
        typeof value.managementToken !== "string") throw Error("Resposta incompatível");
      setManagement(value.managementToken); setUncertain(false); pending.current = null;
      setMessage(value.status === "withdrawn" ? "Resposta já retirada." : "Resposta registrada. Nenhuma mensagem foi autorizada.");
    } catch (error) {
      const state = failure(error); setMessage(state.message); setUncertain(state.ambiguous);
      if (!state.ambiguous) pending.current = null;
    } finally { setBusy(false); }
  }
  async function withdraw() {
    if (busy || !management) return;
    setBusy(true);
    try {
      const value = await source.request("surveys", { version: 1, action: "withdrawResponse", token: management });
      if (!object(value) || value.status !== "withdrawn") throw Error();
      setMessage("Resposta retirada."); setManagement("");
    } catch { setMessage("Não foi possível confirmar a retirada. Tente novamente."); }
    finally { setBusy(false); }
  }
  return <main className="sp-public-registration sp-stack">
    <header><p className="sp-eyebrow">Mandato Prime · {preview ? "Avaliação demonstrativa" : "Avaliação operacional"}</p>
      <h1>{String(resource.data?.title ?? "Avaliação do evento")}</h1></header>
    <ResourceState {...resource} />
    {resource.data && !management && <form className="sp-console-panel sp-work-form" onSubmit={event => { event.preventDefault(); void respond(); }}>
      <h2>{String((resource.data.template as Wire).title)}</h2>
      {((resource.data.template as Wire).questions as Wire[]).map(question => <label key={String(question.id)}>
        {String(question.text)}
        <select required value={answers[String(question.id)] || ""} disabled={busy || uncertain}
          onChange={event => setAnswers(value => ({ ...value, [String(question.id)]: Number(event.target.value) }))}>
          <option value="">Escolha uma nota</option>{[1, 2, 3, 4, 5].map(note =>
            <option key={note} value={note}>{note}</option>)}
        </select></label>)}
      <p className="sp-field-hint">1 = Muito ruim · 5 = Muito boa. A resposta não confirma presença nem identidade.</p>
      <label><input type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} />
        {String((resource.data.template as Wire).consent)}</label>
      <Button type="submit" disabled={busy || uncertain}>Enviar avaliação</Button>
      {uncertain && <Button type="button" disabled={busy} onClick={() => void respond()}>Repetir mesma resposta</Button>}
    </form>}
    {management && <section className="sp-console-panel sp-stack"><h2>Comprovante da avaliação</h2>
      <p>Guarde o acesso para retirar esta resposta. A inscrição no evento permanece separada.</p>
      <Link className="sp-work-link" to={`/eventos/avaliacao?retirada=${encodeURIComponent(management)}`}>
        Guardar acesso à retirada</Link>
      <Button disabled={busy} onClick={() => void withdraw()}>Retirar avaliação</Button>
    </section>}
    {message && <p role="status">{message}</p>}
  </main>;
}
