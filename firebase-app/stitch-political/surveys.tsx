import { Tag, Unavailable } from "./layout";
import { EventPicker } from "./event-picker";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button, Input, Hero, Empty, Pager, useCursor, useResource, ResourceState } from "./ui";
import {
  object,
  text,
  uuid,
  integer,
  failure,
  type ContractSource,
  type Wire,
  type WorkbenchScope,
} from "../../lib/mandato-workbench";
import QRCode from "react-qr-code";
type Form = {
  formId: string;
  kind: "survey" | "feedback";
  title: string;
  question: string | null;
  eventId: string | null;
  state: "draft" | "open" | "closed";
  revision: number;
  responseCount: number;
  activeResponses: number;
  sendCount: 0;
  messaging: "not_configured";
};
const validForm = (v: unknown): v is Form =>
  object(v) &&
  uuid(v.formId) &&
  ["survey", "feedback"].includes(String(v.kind)) &&
  text(v.title, 200) &&
  (v.question === null || text(v.question, 1000)) &&
  (v.eventId === null || uuid(v.eventId)) &&
  ["draft", "open", "closed"].includes(String(v.state)) &&
  integer(v.revision) &&
  integer(v.responseCount) &&
  integer(v.activeResponses) &&
  v.sendCount === 0 &&
  v.messaging === "not_configured";
export function SurveysPage({ source, scope, preview = true }: { source: ContractSource; scope: WorkbenchScope; preview?: boolean }) {
  const route = useLocation();
  const requestedEvent = new URLSearchParams(route.search).get("event");
  const cursor = useCursor(),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<Form | null>(null),
    [title, setTitle] = useState(""),
    [question, setQuestion] = useState(
      "Como avalia a organização e as informações práticas deste evento?",
    ),
    [eventId, setEvent] = useState(
      requestedEvent && uuid(requestedEvent) && scope.permissions.includes("politica.eventos.read")
        ? requestedEvent
        : "",
    ),
    [state, setState] = useState("draft");
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [locked, setLocked] = useState(false),
    [link, setLink] = useState<{ token: string; expiresAt: string } | null>(null),
    [denied, setDenied] = useState(false);
  const pending = useRef<{ request: Wire; accept: (v: unknown) => void } | null>(null);
  const canWrite = scope.permissions.includes("politica.comunicacao.send");
  const forms = useResource(
    () =>
      source.request("feedback", {
        version: 1,
        action: "listForms",
        limit: 20,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Form[]; nextAfterId: string | null } =>
      object(v) &&
      v.version === 1 &&
      Array.isArray(v.items) &&
      v.items.every(validForm) &&
      (v.nextAfterId === null || uuid(v.nextAfterId)),
    [source, cursor.afterId, refresh],
  );
  async function execute() {
    const work = pending.current;
    if (!work || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await source.request("feedback", {
        version: 1,
        ...work.request,
        action: String(work.request.action),
      });
      work.accept(result);
      pending.current = null;
      setLocked(false);
      setMessage("Operação confirmada. Nenhuma mensagem foi enviada.");
      setRefresh((v) => v + 1);
    } catch (e) {
      const f = failure(e);
      setMessage(f.message);
      setDenied(f.denied);
      setLocked(f.ambiguous);
      if (!f.ambiguous) pending.current = null;
    } finally {
      setBusy(false);
    }
  }
  function start(request: Wire, accept: (v: unknown) => void) {
    if (pending.current || busy) return;
    pending.current = { request, accept };
    void execute();
  }
  function edit(form: Form | null, force = false) {
    if (locked && !force) return;
    setSelected(form);
    setTitle(form?.title ?? "");
    setQuestion(
      form?.question ?? "Como avalia a organização e as informações práticas deste evento?",
    );
    setEvent(form?.eventId ?? "");
    setState(form?.state ?? "draft");
    setLink(null);
    setMessage("");
  }
  if (denied) return <Empty title="Acesso revogado">Formulários e links foram removidos.</Empty>;
  return (
    <>
      <Hero eyebrow="Atuação Política · Pesquisas" title="Comunicação & Pesquisas Operacionais">
        Pesquisas do gabinete, vinculadas a evento ou avulsas. Respostas não representam envios nem
        autorização de comunicação.
      </Hero>
      <ResourceState {...forms} />
      <div className="sp-split sp-survey-workspace">
        <div className="sp-stack">
          <section className="sp-console-panel sp-work-section">
            <div className="sp-subhead">
              <h2>{selected ? "Editar pesquisa" : "1. Contexto & Pergunta da Pesquisa"}</h2>
              <Tag>Pesquisa operacional</Tag>
            </div>
            <form
              className="sp-work-form sp-survey-form"
              onSubmit={(e) => {
                e.preventDefault();
                start(
                  {
                    action: "saveForm",
                    formId: selected?.formId ?? crypto.randomUUID(),
                    operationId: crypto.randomUUID(),
                    expectedRevision: selected?.revision ?? 0,
                    kind: selected?.kind ?? "survey",
                    title: title.trim(),
                    question: question.trim(),
                    eventId: eventId.trim() || null,
                    state,
                  },
                  (v) => {
                    if (!object(v) || v.version !== 1 || !validForm(v)) throw Error("invalid");
                    edit(v, true);
                  },
                );
              }}
            >
              <fieldset className="sp-work-form" disabled={!canWrite || busy || locked}>
                <label>
                  Título
                  <Input
                    required
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  Pergunta operacional
                  <textarea
                    required
                    maxLength={1000}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                </label>
                <div>
                  <p className="sp-console-field">Evento autorizado · opcional</p>
                  {scope.permissions.includes("politica.eventos.read") ? (
                    <EventPicker
                      source={source}
                      value={eventId}
                      onChange={setEvent}
                      disabled={!!selected || busy || locked}
                    />
                  ) : (
                    <p className="sp-field-hint">
                      Seleção de evento indisponível para este acesso. Pesquisas avulsas continuam
                      disponíveis.
                    </p>
                  )}
                </div>
                <label>
                  Estado
                  <select value={state} onChange={(e) => setState(e.target.value)}>
                    <option
                      value="draft"
                      disabled={selected?.state === "open" || selected?.state === "closed"}
                    >
                      Rascunho
                    </option>
                    <option value="open" disabled={selected?.state === "closed"}>
                      Aberta
                    </option>
                    <option value="closed">Encerrada</option>
                  </select>
                </label>
                <Button className="sp-console-primary" type="submit">
                  Salvar pesquisa
                </Button>
                <Button type="button" onClick={() => edit(null)}>
                  Novo formulário
                </Button>
              </fieldset>
            </form>
            {message && <p role="status">{message}</p>}
            {locked && (
              <Button disabled={busy} onClick={() => void execute()}>
                Repetir mesma operação
              </Button>
            )}
            {selected && (
              <div className="sp-work-actions">
                <span className="sp-badge">Revisão {selected.revision}</span>
                <Button
                  disabled={!canWrite || busy || locked || selected.state !== "open"}
                  onClick={() =>
                    start(
                      {
                        action: "issueLink",
                        formId: selected.formId,
                        operationId: crypto.randomUUID(),
                        expiresAt: new Date(Date.now() + 86400000).toISOString(),
                      },
                      (v) => {
                        if (
                          !object(v) ||
                          v.version !== 1 ||
                          !text(v.token, 5000) ||
                          typeof v.expiresAt !== "string"
                        )
                          throw Error("invalid");
                        setLink({ token: v.token, expiresAt: v.expiresAt });
                      },
                    )
                  }
                >
                  Emitir link
                </Button>
              </div>
            )}
            {link && (
              <section className="sp-work-section">
                <Link
                  className="sp-work-link"
                  to={`/eventos/pesquisa?token=${encodeURIComponent(link.token)}`}
                >
                  Abrir pesquisa pública
                </Link>
                <p>
                  Validade: {new Date(link.expiresAt).toLocaleString("pt-BR")}{preview ? ' · link sintético da sessão.' : ' · guarde o link para compartilhar.'}
                </p>
                <div
                  className="sp-issued-qr"
                  style={{ background: "#fff", padding: 12, width: "fit-content" }}
                >
                  <QRCode
                    size={160}
                    value={`${location.origin}/eventos/pesquisa?token=${encodeURIComponent(link.token)}`}
                  />
                </div>
                <Button
                  disabled={busy || locked}
                  onClick={() =>
                    start({ action: "revokeLink", token: link.token }, (v) => {
                      if (!object(v) || v.status !== "revoked") throw Error("invalid");
                      setLink(null);
                    })
                  }
                >
                  Revogar link
                </Button>
              </section>
            )}
          </section>
        </div>
        <aside className="sp-stack">
          <section className="sp-console-panel sp-stack">
            <h2>Respostas & Estado</h2>
            <dl className="sp-review-counts">
              <div>
                <dt>Respostas cumulativas</dt>
                <dd>{selected?.responseCount ?? "—"}</dd>
              </div>
              <div>
                <dt>Respostas ativas</dt>
                <dd>{selected?.activeResponses ?? "—"}</dd>
              </div>
              <div>
                <dt>Envios</dt>
                <dd>{selected?.sendCount ?? "—"}</dd>
              </div>
            </dl>
            <p className="sp-field-hint">
              {selected
                ? selected.state === "open"
                  ? "Pesquisa aberta para respostas."
                  : selected.state === "closed"
                    ? "Pesquisa encerrada."
                    : "Rascunho ainda não publicado."
                : "Selecione uma pesquisa para consultar as contagens."}
            </p>
          </section>
          {forms.data && (
            <>
              <section className="sp-console-panel sp-work-section">
                <h2>Pesquisas do gabinete</h2>
                {forms.data.items.map((f) => (
                  <article className="sp-work-row" key={f.formId}>
                    <div>
                      <h3>{f.title}</h3>
                      <p>
                        {f.state === "open"
                          ? "Aberta"
                          : f.state === "closed"
                            ? "Encerrada"
                            : "Rascunho"}{" "}
                        · {f.responseCount} respostas cumulativas · {f.activeResponses} ativas · 0
                        envios
                      </p>
                    </div>
                    <Button disabled={locked || busy} onClick={() => edit(f)}>
                      Abrir pesquisa
                    </Button>
                  </article>
                ))}
                {!forms.data.items.length && <p>Nenhuma pesquisa cadastrada neste gabinete.</p>}
              </section>
              <Pager
                {...cursor}
                next={forms.data.nextAfterId}
                onNext={() => cursor.next(forms.data!.nextAfterId!)}
                onBack={cursor.previous}
                label="pesquisas"
              />
            </>
          )}
          <Unavailable title="Envio e segmentação">
            Transporte e campanhas por interesse ainda não estão disponíveis. Responder à pesquisa
            não autoriza comunicação.
          </Unavailable>
        </aside>
      </div>
    </>
  );
}
export function PublicSurveyPage({ source, preview = true }: { source: ContractSource; preview?: boolean }) {
  const location = useLocation(),
    token = new URLSearchParams(location.search).get("token") ?? "",
    resource = useResource(
      () => source.request("feedback", { version: 1, action: "getPublicForm", token }),
      (v): v is Wire =>
        object(v) &&
        v.version === 1 &&
        text(v.title, 200) &&
        v.consentVersion === "feedback_v1" &&
        typeof v.consentText === "string",
      [source, token],
    );
  useEffect(() => { window.scrollTo(0, 0); }, [token]);
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(""),
    [answer, setAnswer] = useState(""),
    [feedback, setFeedback] = useState(""),
    [consent, setConsent] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [withdrawal, setWithdrawal] = useState<string | null>(null),
    [withdrawn, setWithdrawn] = useState(false);
  const pending = useRef<{ responseId: string; fields: Wire } | null>(null),
    [uncertain, setUncertain] = useState(false);
  const [remember, setRemember] = useState(false);
  function eraseFill() {
    try {
      localStorage.removeItem("stitch-survey-fill");
      setRemember(false);
      setMessage("Preenchimento guardado apagado deste dispositivo.");
    } catch {
      setMessage("Não foi possível apagar o preenchimento local.");
    }
  }
  function loadFill() {
    try {
      const raw = localStorage.getItem("stitch-survey-fill");
      if (!raw || raw.length > 2000) return;
      const v = JSON.parse(raw);
      if (object(v)) {
        setName(typeof v.name === "string" ? v.name.slice(0, 200) : "");
        setEmail(typeof v.email === "string" ? v.email.slice(0, 254) : "");
        setPhone(typeof v.phone === "string" ? v.phone.slice(0, 16) : "");
      }
    } catch {
      setMessage("Preenchimento local indisponível.");
    }
  }
  async function submit() {
    if (busy) return;
    setBusy(true);
    if (!pending.current)
      pending.current = {
        responseId: crypto.randomUUID(),
        fields: {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          answer: answer.trim(),
          feedback: feedback.trim(),
          consentVersion: "feedback_v1",
          consent,
        },
      };
    try {
      const v = await source.request("feedback", {
        version: 1,
        action: "respond",
        token,
        ...pending.current,
      });
      if (!object(v) || v.version !== 1 || !text(v.withdrawalToken, 5000)) throw Error("invalid");
      if (remember) {
        try {
          localStorage.setItem("stitch-survey-fill", JSON.stringify({ name, email, phone }));
        } catch {
          /* Optional fill preference. */
        }
      }
      setWithdrawal(v.withdrawalToken);
      setMessage(preview ? "Resposta recebida na simulação. Isso não autoriza comunicações." : "Resposta recebida. Isso não autoriza comunicações.");
    } catch (e) {
      const f = failure(e);
      setMessage(f.message);
      setUncertain(f.ambiguous);
      if (!f.ambiguous) pending.current = null;
    } finally {
      setBusy(false);
    }
  }
  async function withdraw() {
    if (!withdrawal) return;
    setBusy(true);
    try {
      const v = await source.request("feedback", {
        version: 1,
        action: "withdrawResponse",
        token: withdrawal,
      });
      if (!object(v) || v.status !== "withdrawn") throw Error();
      setWithdrawn(true);
      setName("");
      setEmail("");
      setPhone("");
      setAnswer("");
      setFeedback("");
      pending.current = null;
      setMessage(preview ? "Resposta retirada nesta simulação." : "Resposta retirada.");
    } catch {
      setMessage("Não foi possível confirmar a retirada. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="sp-public-registration">
      <header>
        <p className="sp-eyebrow">{preview ? 'Mandato Prime · Formulário público demonstrativo' : 'Mandato Prime · Formulário público'}</p>
        <h1>{String(resource.data?.title ?? "Pesquisa do gabinete")}</h1>
      </header>
      <ResourceState {...resource} />
      {message && <p role="status">{message}</p>}
      {resource.data && !withdrawal && (
        <form
          className="sp-console-panel sp-work-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <fieldset className="sp-work-form" disabled={busy || uncertain}>
            <div className="sp-work-actions">
              <Button type="button" onClick={loadFill}>
                Usar preenchimento guardado
              </Button>
              <Button type="button" onClick={eraseFill}>
                Apagar preenchimento guardado
              </Button>
            </div>
            <label>
              Nome
              <Input
                required
                maxLength={200}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              E-mail
              <Input
                required
                type="email"
                maxLength={254}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Telefone
              <Input
                required
                type="tel"
                pattern={"\\+?[0-9]{10,15}"}
                maxLength={16}
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            <label>
              {String(resource.data.question)}
              <textarea
                required
                maxLength={5000}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
              />
            </label>
            <label>
              Feedback
              <textarea
                required
                maxLength={5000}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              Guardar nome e contato neste dispositivo até eu apagar
            </label>
            <p className="sp-field-hint">
              Opcional. Pessoas que usam este dispositivo podem acessar o preenchimento. Respostas e
              consentimentos não são guardados.
            </p>
            <label>
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              {String(resource.data.consentText)}
            </label>
            <Button className="sp-console-primary" type="submit">
              {preview ? 'Enviar resposta na simulação' : 'Enviar resposta'}
            </Button>
          </fieldset>
          {uncertain && (
            <Button disabled={busy} onClick={() => void submit()}>
              Repetir mesma resposta
            </Button>
          )}
        </form>
      )}
      {withdrawal && !withdrawn && (
        <section className="sp-console-panel sp-work-section">
          <p>Guarde este comprovante nesta sessão para retirar sua resposta.</p>
          <Button disabled={busy} onClick={() => void withdraw()}>
            Retirar minha resposta
          </Button>
        </section>
      )}
      {withdrawal && <Button onClick={eraseFill}>Apagar preenchimento guardado</Button>}
    </main>
  );
}
