import { ParticipantPicker } from "./participant-picker";
import { Camera, Search, Send, Landmark } from "lucide-react";
import { Tag, Unavailable } from "./layout";
import { Link } from "react-router-dom";
import { useState, useEffect } from "react";
import QRCode from "react-qr-code";
import { Plus, CalendarDays } from "lucide-react";
import { Button } from "./ui";
import { Input } from "./ui";
import { SemanticText } from "./ui";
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
} from "./ui";
import {
  validEvent,
  validRegistration,
  page,
  object,
  text,
  integer,
  date,
  uuid,
  hasGrant,
  failure,
  safeDownloadUrl,
  displayDate,
  type CabinetEvent,
  type Registration,
  type ContractSource,
  type WorkbenchScope,
  type Wire,
} from "../../lib/mandato-workbench";
export function EventsPage({ source, scope }: { source: ContractSource; scope: WorkbenchScope }) {
  const cursor = useCursor(),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<{ id: string; origin: HTMLElement } | null>(null),
    write = hasGrant(scope, "politica.eventos.write");
  const resource = useResource(
    () =>
      source.request("events", {
        version: 1,
        action: "listEvents",
        limit: 20,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: CabinetEvent[]; nextAfterId: string | null } =>
      page(v, validEvent),
    [source, cursor.afterId, refresh],
  );
  return (
    <>
      <Hero
        eyebrow="Território e agenda · Eventos"
        title="Agenda & Gestão de Eventos"
        action={
          write &&
          !resource.denied && (
            <Button
              className="sp-console-primary"
              onClick={(e) => setSelected({ id: "new", origin: e.currentTarget })}
            >
              <Plus />
              Novo evento
            </Button>
          )
        }
      >
        Organize eventos, inscrições e presença interna com consentimentos separados por finalidade.
      </Hero>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <div className="sp-work-grid">
            {resource.data.items.map((ev) => (
              <article key={ev.id} className="sp-console-panel sp-work-card">
                <CalendarDays />
                <SemanticText tone={ev.active ? "information" : "neutral"}>
                  {ev.active ? "Ativo" : "Inativo"}
                </SemanticText>
                <h2>{ev.title}</h2>
                <p>{displayDate(ev.startsAt)}</p>
                <p>{ev.location || "Local não informado"}</p>
                <Button
                  className="sp-console-secondary"
                  onClick={(e) => setSelected({ id: ev.id, origin: e.currentTarget })}
                >
                  Abrir evento
                </Button>
              </article>
            ))}
          </div>
          {!resource.data.items.length && (
            <Empty title="Nenhum evento nesta página">Crie um evento no contexto autorizado.</Empty>
          )}
          <Pager
            {...cursor}
            next={resource.data.nextAfterId}
            onNext={() => cursor.next(resource.data!.nextAfterId!)}
            onBack={cursor.previous}
            label="eventos"
          />
        </>
      )}
      {selected && !resource.denied && (
        <WorkModal
          title={selected.id === "new" ? "Novo evento" : "Evento do gabinete"}
          description="Inscrição não confirma identidade nem presença. Alterar o evento invalida os convites da revisão anterior."
          origin={selected.origin}
          onClose={() => {
            setSelected(null);
            setRefresh((n) => n + 1);
          }}
        >
          <EventEditor id={selected.id} source={source} scope={scope} />
        </WorkModal>
      )}
    </>
  );
}
export function EventEditor({
  id,
  source,
  scope,
  onLockedChange,
  onSaved,
}: {
  id: string;
  source: ContractSource;
  scope: WorkbenchScope;
  onLockedChange?: (locked: boolean) => void;
  onSaved?: (id: string) => void;
}) {
  const resource = useResource(
    () =>
      id === "new"
        ? Promise.resolve(null)
        : source.request("events", { version: 1, action: "getEvent", eventId: id }),
    (v): v is CabinetEvent | null =>
      v === null ||
      (validEvent(v) && v.id === id && integer(v.registrationCount) && integer(v.checkInCount)),
    [source, id],
  );
  return (
    <>
      <ResourceState {...resource} />
      {!resource.loading && !resource.error && (
        <EventForm
          key={resource.data?.revision ?? 0}
          original={resource.data}
          onLockedChange={onLockedChange}
          onSaved={onSaved}
          source={source}
          scope={scope}
        />
      )}
    </>
  );
}
function localTime(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function EventForm({
  original,
  source,
  scope,
  onLockedChange,
  onSaved,
}: {
  original: CabinetEvent | null;
  onLockedChange?: (locked: boolean) => void;
  onSaved?: (id: string) => void;
  source: ContractSource;
  scope: WorkbenchScope;
}) {
  const [id] = useState(() => original?.id ?? crypto.randomUUID()),
    [revision, setRevision] = useState(original?.revision ?? 0),
    [title, setTitle] = useState(original?.title ?? ""),
    [start, setStart] = useState(localTime(original?.startsAt)),
    [end, setEnd] = useState(localTime(original?.endsAt)),
    [location, setLocation] = useState(original?.location ?? ""),
    [requester, setRequester] = useState(original?.requester ?? ""),
    [responsible, setResponsible] = useState(original?.officeResponsible ?? ""),
    [assessors, setAssessors] = useState(original?.assessors ?? ""),
    [amendmentReferences, setAmendmentReferences] = useState(original?.amendmentReferences ?? ""),
    [active, setActive] = useState(original?.active ?? true),
    [publicEnabled, setPublic] = useState(original?.publicRegistrationEnabled ?? false),
    [tab, setTab] = useState("event"),
    [invite, setInvite] = useState<Wire | null>(null);
  const write = hasGrant(scope, "politica.eventos.write"),
    operation = useOperation(source, "events", (r) => {
      if (text(r.token, 500)) {
        setInvite(r);
        return;
      }
      if (r.resourceId !== id || !integer(r.revision)) throw Error();
      setRevision(r.revision);
      setInvite(null);
      onSaved?.(id);
    });
  useEffect(() => {
    onLockedChange?.(operation.locked);
  }, [onLockedChange, operation.locked]);
  if (operation.denied)
    return <Empty title="Acesso revogado">Os dados do evento foram removidos.</Empty>;
  return (
    <>
      <div className="sp-work-tabs" role="group" aria-label="Seções do evento">
        {[
          ["event", "Evento"],
          ...(revision > 0
            ? [
                ["registrations", "Inscrições"],
                ["photos", "Acervo"],
              ]
            : []),
        ].map(([v, l]) => (
          <Button
            key={v}
            className="sp-console-secondary"
            aria-pressed={tab === v}
            onClick={() => setTab(v)}
          >
            {l}
          </Button>
        ))}
      </div>
      {tab === "event" && (
        <>
          <form
            className="sp-work-form sp-event-edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              operation.run({
                action: "saveEvent",
                eventId: id,
                expectedRevision: revision,
                fields: {
                  title: title.trim(),
                  startsAt: new Date(start).toISOString(),
                  endsAt: end ? new Date(end).toISOString() : null,
                  location: location.trim(),
                  active,
                  publicRegistrationEnabled: publicEnabled,
                  requester: requester.trim() || null,
                  officeResponsible: responsible.trim() || null,
                  assessors: assessors.trim() || null,
                  amendmentReferences: amendmentReferences.trim() || null,
                },
              });
            }}
          >
            <fieldset disabled={!write || operation.locked} className="sp-work-form">
              <label>
                Título do evento
                <Input
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label>
                Início do evento · horário local
                <Input
                  type="datetime-local"
                  required
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                Fim do evento · horário local
                <Input
                  type="datetime-local"
                  min={start || undefined}
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
              <label>
                Local do evento
                <Input
                  maxLength={300}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </label>
              <label>
                Solicitante declarado
                <Input
                  maxLength={300}
                  value={requester}
                  onChange={(e) => setRequester(e.target.value)}
                />
              </label>
              <label>
                Responsável declarado
                <Input
                  maxLength={200}
                  value={responsible}
                  onChange={(e) => setResponsible(e.target.value)}
                />
              </label>
              <label>
                Assessores · texto administrativo
                <Input
                  maxLength={500}
                  value={assessors}
                  onChange={(e) => setAssessors(e.target.value)}
                />
              </label>
              <label>
                Referências de emendas · declaração
                <Input
                  maxLength={500}
                  value={amendmentReferences}
                  onChange={(e) => setAmendmentReferences(e.target.value)}
                />
              </label>
              <p className="sp-field-hint">
                Esses textos não criam vínculos com membros, lideranças ou emendas.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Evento ativo
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={publicEnabled}
                  onChange={(e) => setPublic(e.target.checked)}
                />
                Permitir inscrição pública
              </label>
              {write && (
                <Button className="sp-console-primary" type="submit">
                  Salvar evento
                </Button>
              )}
            </fieldset>
          </form>
          {original && (
            <p className="sp-field-hint">
              {original.registrationCount} inscrições cumulativas · {original.checkInCount}{" "}
              check-ins internos na posição consultada. Revisão {revision}.
            </p>
          )}
          {revision > 0 && write && active && publicEnabled && (
            <section className="sp-work-section">
              <h2>Convite público</h2>
              <p>
                Token opaco válido por 24 horas, vinculado ao emissor e à revisão atual do evento.
              </p>
              <Button
                className="sp-console-secondary"
                disabled={operation.locked}
                onClick={() =>
                  operation.run({
                    action: "createInvite",
                    eventId: id,
                    expiresAt: new Date(Date.now() + 86400000).toISOString(),
                  })
                }
              >
                Gerar convite de inscrição
              </Button>
              {invite && (
                <>
                  <p>Expira em {displayDate(String(invite.expiresAt))}.</p>
                  <a
                    className="sp-work-link"
                    href={`/stitch-shell-preview.html#/political/inscricao?convite=${encodeURIComponent(String(invite.token))}`}
                    onClick={(e) => {
                      e.preventDefault();
                      window.location.href = e.currentTarget.href;
                    }}
                  >
                    Abrir formulário do convite
                  </a>
                  <div
                    className="sp-issued-qr"
                    style={{
                      background: "white",
                      padding: 12,
                      width: "fit-content",
                      borderRadius: 12,
                    }}
                  >
                    <QRCode
                      size={160}
                      value={`${window.location.origin}/stitch-shell-preview.html#/political/inscricao?convite=${encodeURIComponent(String(invite.token))}`}
                      title="QR do convite sintético"
                    />
                  </div>
                  <p className="sp-field-hint">
                    Prévia: o convite é sintético e permanece somente na memória desta sessão. Não é
                    um convite real.
                  </p>
                </>
              )}
            </section>
          )}
        </>
      )}
      <OperationState operation={operation} />
      {revision > 0 && tab === "registrations" && (
        <EventRegistrations eventId={id} source={source} write={write} scope={scope} />
      )}{" "}
      {revision > 0 && tab === "photos" && (
        <EventPhotos eventId={id} source={source} write={write} />
      )}
    </>
  );
}
export function EventRegistrations({
  mode = "all",
  eventId,
  source,
  write,
  scope,
  onCheckIn,
}: {
  mode?: "all" | "checkin" | "communication";
  onCheckIn?: () => void;
  eventId: string;
  source: ContractSource;
  write: boolean;
  scope: WorkbenchScope;
}) {
  const cursor = useCursor(),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<string[]>([]),
    [channel, setChannel] = useState("email"),
    [notice, setNotice] = useState<Wire | null>(null),
    [noticeError, setNoticeError] = useState(""),
    [noticePending, setNoticePending] = useState<{
      id: string;
      ids: string[];
      channel: string;
    } | null>(null),
    [noticeBusy, setNoticeBusy] = useState(false),
    [checked, setChecked] = useState<string[]>([]),
    [nameQuery, setNameQuery] = useState("");
  const resource = useResource(
    () =>
      source.request("events", {
        version: 1,
        action: "listRegistrations",
        eventId,
        limit: 20,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Registration[]; nextAfterId: string | null } =>
      page(v, validRegistration),
    [source, eventId, cursor.afterId, refresh],
  );
  const operation = useOperation(source, "events", (r) => {
    if (!uuid(r.resourceId)) throw Error();
    setChecked((v) => [...v, r.resourceId as string]);
    onCheckIn?.();
    setRefresh((n) => n + 1);
  });
  const canNotice =
    hasGrant(scope, "politica.segmentos.read") && hasGrant(scope, "politica.comunicacao.send");
  async function prepare() {
    if (noticeBusy) return;
    const work = noticePending ?? { id: crypto.randomUUID(), ids: selected, channel };
    setNoticePending(work);
    setNoticeBusy(true);
    setNoticeError("");
    try {
      const v = await source.request("notices", {
        version: 1,
        action: "prepareNotice",
        eventId,
        operationId: work.id,
        registrationIds: work.ids,
        channel: work.channel,
      });
      if (!validNotice(v)) throw Error();
      setNotice(v);
      setNoticePending(null);
    } catch (e) {
      setNoticeError(failure(e).message);
      if (!failure(e).ambiguous) setNoticePending(null);
    } finally {
      setNoticeBusy(false);
    }
  }
  async function refreshNotice() {
    if (!notice || noticeBusy) return;
    setNoticeBusy(true);
    try {
      const v = await source.request("notices", {
        version: 1,
        action: "getNotice",
        eventId,
        noticeId: notice.noticeId,
      });
      if (!validNotice(v)) throw Error();
      setNotice(v);
    } catch (e) {
      setNoticeError(failure(e).message);
    } finally {
      setNoticeBusy(false);
    }
  }
  async function cancel() {
    if (!notice || noticeBusy) return;
    setNoticeBusy(true);
    try {
      const v = await source.request("notices", {
        version: 1,
        action: "cancelNotice",
        eventId,
        noticeId: notice.noticeId,
      });
      if (!validNotice(v)) throw Error();
      setNotice(v);
    } catch (e) {
      setNoticeError(failure(e).message);
    } finally {
      setNoticeBusy(false);
    }
  }
  if (operation.denied || resource.denied)
    return <Empty title="Acesso revogado">As inscrições foram removidas.</Empty>;
  const participants = (
    <>
      <ResourceState {...resource} />
      <label className="sp-quick-search">
        <Search aria-hidden="true" />
        <input
          type="search"
          className="stitch-input"
          aria-label="Buscar inscrito nesta página"
          placeholder="Filtrar inscrito pelo nome…"
          value={nameQuery}
          onChange={(e) => setNameQuery(e.target.value)}
        />
      </label>
      <div
        className={`sp-table-wrap sp-registration-table ${mode === "communication" ? "is-communication" : ""}`}
      >
        <table className="sp-table">
          <caption>Até 20 inscrições por página · contatos privados não são exibidos.</caption>
          <thead>
            <tr>
              {canNotice && mode !== "checkin" && <th>Selecionar</th>}
              <th>Participante</th>
              <th>Estado</th>
              {write && mode !== "communication" && <th>Ação</th>}
            </tr>
          </thead>
          <tbody>
            {resource.data?.items
              .filter((r) =>
                r.name.toLocaleLowerCase("pt-BR").includes(nameQuery.toLocaleLowerCase("pt-BR")),
              )
              .map((r) => (
                <tr key={r.id}>
                  {canNotice && mode !== "checkin" && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${r.name} para aviso`}
                        disabled={
                          noticeBusy ||
                          !!noticePending ||
                          r.state !== "registered" ||
                          (!selected.includes(r.id) && selected.length >= 20)
                        }
                        checked={selected.includes(r.id)}
                        onChange={(e) =>
                          setSelected((v) =>
                            e.target.checked ? [...v, r.id] : v.filter((id) => id !== r.id),
                          )
                        }
                      />
                    </td>
                  )}
                  <td>
                    <strong>{r.name}</strong>
                    <small style={{ display: "block" }}>Identidade declarada</small>
                  </td>
                  <td>
                    <Tag tone={checked.includes(r.id) ? "success" : ""}>
                      {checked.includes(r.id)
                        ? "Check-in confirmado"
                        : r.state === "registered"
                          ? "Inscrição ativa"
                          : "Retirada"}
                    </Tag>
                  </td>
                  {write && mode !== "communication" && (
                    <td>
                      {r.state === "registered" && (
                        <Button
                          disabled={operation.locked || checked.includes(r.id)}
                          onClick={() =>
                            operation.run({ action: "checkIn", eventId, registrationId: r.id })
                          }
                        >
                          {checked.includes(r.id) ? "Check-in confirmado" : "Registrar check-in"}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <OperationState operation={operation} />
      {resource.data && (
        <Pager
          {...cursor}
          next={resource.data.nextAfterId}
          onNext={() => {
            setSelected([]);
            cursor.next(resource.data!.nextAfterId!);
          }}
          onBack={() => {
            setSelected([]);
            cursor.previous();
          }}
          label="inscrições"
        />
      )}
      <small>
        Check-ins confirmados nesta sessão são marcados após o recibo. A listagem não informa
        presença anterior.
      </small>
    </>
  );
  const preparation =
    canNotice && mode !== "checkin" ? (
      <section className="sp-console-panel sp-stack">
        <div className="sp-subhead">
          <h2>2. Preparar Aviso Operacional</h2>
          <Send aria-hidden="true" />
        </div>
        <p className="sp-field-hint">
          Selecione até 20 inscrições e revise a finalidade. Preparação não envia mensagens.
        </p>
        <div className="sp-work-form">
          <label>
            Canal do aviso
            <select
              aria-label="Canal do aviso"
              disabled={!!noticePending || noticeBusy}
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
              <option value="email">E-mail</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </label>
          <label>
            Finalidade
            <input className="stitch-input" value="Aviso operacional do evento" readOnly />
          </label>
        </div>
        <Unavailable title="Texto livre e campanhas">
          Mensagens personalizadas e segmentação por interesse ainda estão indisponíveis.
        </Unavailable>
        <div className="sp-panel-actions">
          <Link
            className="stitch-button"
            to={`/political/pesquisas?event=${encodeURIComponent(eventId)}`}
          >
            Pesquisa do evento
          </Link>
          <Button
            className="sp-console-primary"
            disabled={noticeBusy || (!noticePending && (!selected.length || selected.length > 20))}
            onClick={prepare}
          >
            {noticePending ? "Conciliar mesma preparação" : "Preparar aviso"}
          </Button>
        </div>
        {noticeError && <p role="alert">{noticeError}</p>}
      </section>
    ) : null;
  const result = (
    <aside className="sp-console-panel sp-stack">
      <div className="sp-subhead">
        <h2>Revisão & Resultado</h2>
        <Tag>{notice ? "Preparação" : "Revisão"}</Tag>
      </div>
      <p>
        <strong>{selected.length}</strong> inscrições selecionadas nesta página.
      </p>
      {notice ? (
        <>
          <Tag tone={notice.state === "cancelled" ? "" : "attention"}>
            {notice.state === "cancelled" ? "Preparação cancelada" : "Aviso preparado"}
          </Tag>
          <p className="sp-field-hint">Nenhum envio realizado. Transporte não configurado.</p>
          <dl className="sp-review-counts">
            {[
              ["Aptas na inscrição", "eligible"],
              ["Titularidade não verificada", "ownership_unverified"],
              ["Consentimento indisponível", "consent_unavailable"],
              ["Contato indisponível", "contact_unavailable"],
            ].map(([label, key]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{String((notice.counts as Wire)[key] ?? 0)}</dd>
              </div>
            ))}
          </dl>
          <Button onClick={refreshNotice} disabled={noticeBusy}>
            Atualizar elegibilidade
          </Button>
          {notice.state !== "cancelled" && (
            <Button onClick={cancel} disabled={noticeBusy}>
              Cancelar preparação
            </Button>
          )}
        </>
      ) : (
        <p className="sp-field-hint">O resultado aparecerá após a preparação confirmada.</p>
      )}
      <Unavailable title="Envios e respostas são distintos">
        Titularidade e consentimento devem ser revalidados antes de qualquer transporte.
      </Unavailable>
    </aside>
  );
  return mode === "communication" ? (
    <div className="sp-split">
      <div className="sp-stack">
        <section className="sp-console-panel sp-stack">
          <div className="sp-subhead">
            <h2>1. Seleção de Público por Inscrição</h2>
            <Tag>{selected.length} selecionadas</Tag>
          </div>
          {participants}
        </section>
        {preparation}
      </div>
      {result}
    </div>
  ) : (
    <div className="sp-stack">
      {participants}
      {preparation}
      {preparation && result}
    </div>
  );
}

function validNotice(v: unknown): v is Wire {
  return (
    object(v) &&
    v.version === 1 &&
    text(v.noticeId, 100) &&
    ["prepared", "cancelled"].includes(String(v.state)) &&
    v.eligibilityScope === "REGISTRATION_ONLY" &&
    v.transport === "not_configured" &&
    object(v.counts) &&
    object(v.delivery) &&
    ["active", "changed", "inactive"].includes(String(v.eventState))
  );
}
export function EventPhotos({
  eventId,
  source,
  write,
}: {
  eventId: string;
  source: ContractSource;
  write: boolean;
}) {
  const cursor = useCursor(),
    [refresh, setRefresh] = useState(0),
    [photoQuery, setPhotoQuery] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [declaration, setDeclaration] = useState("no_identifiable_people"),
    [ids, setIds] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<{
      operationId: string;
      base64: string;
      mime: string;
      registrationIds: string[];
      subjectsDeclaration: string;
    } | null>(null),
    [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const resource = useResource(
    () =>
      source.request("media", {
        version: 1,
        action: "listPhotos",
        eventId,
        limit: 20,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Wire[]; nextAfterId: string | null } =>
      page(
        v,
        (r): r is Wire =>
          object(r) &&
          text(r.id, 100) &&
          ["image/png", "image/jpeg"].includes(String(r.mime)) &&
          integer(r.size) &&
          r.size <= 2097152 &&
          r.subjectEvidence === "OPERATOR_DECLARATION",
      ) &&
      object(v) &&
      v.faceSearch === "not_supported",
    [source, eventId, cursor.afterId, refresh],
  );
  async function upload() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      let work = pending;
      if (!work) {
        if (!file || file.size > 2097152 || !["image/png", "image/jpeg"].includes(file.type))
          throw Error("file");
        const bytes = new Uint8Array(await file.arrayBuffer());
        const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71,
          jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
        if (file.type === "image/png" ? !png : !jpeg) throw Error("file");
        const registrationIds =
          declaration === "listed_participants_only" ? ids.split(/[\s,]+/).filter(Boolean) : [];
        if (
          declaration === "listed_participants_only" &&
          (!registrationIds.length ||
            registrationIds.length > 20 ||
            !registrationIds.every(uuid) ||
            new Set(registrationIds).size !== registrationIds.length)
        )
          throw Error("ids");
        let binary = "";
        for (const b of bytes) binary += String.fromCharCode(b);
        work = {
          operationId: crypto.randomUUID(),
          base64: btoa(binary),
          mime: file.type,
          registrationIds,
          subjectsDeclaration: declaration,
        };
        setPending(work);
      }
      const v = await source.request("media", {
        version: 1,
        action: "uploadPhoto",
        eventId,
        ...work,
      });
      if (!object(v) || v.version !== 1 || v.status !== "completed" || !text(v.photoId, 100))
        throw Error();
      setPending(null);
      setFile(null);
      setRefresh((n) => n + 1);
      setError("Foto sintética registrada no acervo privado. Nenhum arquivo real foi enviado.");
    } catch (e) {
      setError(
        e instanceof Error && e.message === "file"
          ? "Escolha JPEG ou PNG válido, com até 2 MiB."
          : e instanceof Error && e.message === "ids"
            ? "Selecione de 1 a 20 inscrições autorizadas."
            : failure(e).message,
      );
    } finally {
      setBusy(false);
    }
  }
  async function download(photoId: string) {
    setLink(null);
    try {
      const v = await source.request("media", {
        version: 1,
        action: "getPhotoLink",
        eventId,
        photoId,
      });
      if (
        !object(v) ||
        v.version !== 1 ||
        !safeDownloadUrl(v.url) ||
        !date(v.expiresAt) ||
        typeof v.expiresAt !== "string" ||
        Date.parse(v.expiresAt) <= Date.now() ||
        Date.parse(v.expiresAt) > Date.now() + 61000
      )
        throw Error();
      setLink({ url: safeDownloadUrl(v.url)!, expiresAt: v.expiresAt });
    } catch (e) {
      setError(failure(e).message);
    }
  }
  return (
    <div className="sp-stack">
      <section className="sp-console-panel sp-gallery-toolbar">
        <label className="sp-quick-search">
          <Search aria-hidden="true" />
          <input
            className="stitch-input"
            type="search"
            aria-label="Buscar fotos nesta página"
            placeholder="Buscar data ou formato nesta página…"
            value={photoQuery}
            onChange={(e) => setPhotoQuery(e.target.value)}
          />
        </label>
        <Tag>{resource.data?.items.length ?? "—"} nesta página</Tag>
        <Button disabled title="Busca facial e filtros por pessoa não são suportados">
          <Camera aria-hidden="true" />
          Buscar por Pessoa
        </Button>
      </section>
      <ResourceState {...resource} />
      {write && !resource.denied && (
        <details className="sp-console-panel sp-upload" open={pending ? true : undefined}>
          <summary>
            <Camera aria-hidden="true" />
            Adicionar fotos ao evento
          </summary>{" "}
          <form
            className="sp-work-form sp-work-section"
            onSubmit={(e) => {
              e.preventDefault();
              upload();
            }}
          >
            <fieldset className="sp-work-form" disabled={busy || !!pending}>
              <label>
                Arquivo JPEG ou PNG · até 2 MiB
                <Input
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <label>
                Declaração sobre as pessoas na foto
                <select value={declaration} onChange={(e) => setDeclaration(e.target.value)}>
                  <option value="no_identifiable_people">Não há pessoas identificáveis</option>
                  <option value="listed_participants_only">Somente participantes listados</option>
                </select>
              </label>
              {declaration === "listed_participants_only" && (
                <div className="sp-wide">
                  <ParticipantPicker
                    source={source}
                    eventId={eventId}
                    value={ids}
                    onChange={setIds}
                    disabled={busy || !!pending}
                  />
                </div>
              )}
            </fieldset>
            <Button
              className="sp-console-primary"
              disabled={busy || (!file && !pending)}
              type="submit"
            >
              {pending ? "Conciliar mesmo upload" : "Adicionar foto ao acervo"}
            </Button>
          </form>
        </details>
      )}
      {resource.data && !resource.data.items.length && (
        <section className="sp-console-panel sp-gallery-empty">
          <Camera aria-hidden="true" />
          <h2>Acervo do Evento</h2>
          <p>
            Nenhuma foto nesta página. Os arquivos autorizados aparecerão em cartões, com data e
            origem.
          </p>
        </section>
      )}
      <section className="sp-gallery" aria-label="Galeria privada de fotos">
        {resource.data?.items
          .filter((p) =>
            `${p.mime} ${displayDate(String(p.createdAt))}`
              .toLocaleLowerCase("pt-BR")
              .includes(photoQuery.toLocaleLowerCase("pt-BR")),
          )
          .map((p) => (
            <article className="sp-console-panel sp-photo-card" key={String(p.id)}>
              <div className="sp-photo-thumbnail">
                <Camera aria-hidden="true" />
                <small>Prévia privada indisponível</small>
                <Tag>Acervo do evento</Tag>
              </div>
              <div>
                <h2>Foto registrada no evento</h2>
                <p>{displayDate(String(p.createdAt))}</p>
                <small>
                  {p.mime === "image/png" ? "PNG" : "JPEG"} · {Math.ceil(Number(p.size) / 1024)} KiB
                </small>
              </div>
              <Tag>Declaração do operador</Tag>
              <div className="sp-photo-actions">
                <small>Arquivo privado</small>
                <Button onClick={() => download(String(p.id))}>Solicitar link privado</Button>
              </div>
            </article>
          ))}
      </section>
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
          Baixar foto · vence {displayDate(link.expiresAt)}
        </a>
      )}
      {resource.data && (
        <Pager
          {...cursor}
          next={resource.data.nextAfterId}
          onNext={() => cursor.next(resource.data!.nextAfterId!)}
          onBack={cursor.previous}
          label="fotos"
        />
      )}
      {error && <p role="status">{error}</p>}
      <Unavailable title="Marcação, busca facial e publicação">
        Busca por pessoa, retratos e seleção sensível aguardam as operações próprias. O acervo é
        privado.
      </Unavailable>
    </div>
  );
}
export function PublicRegistrationPage({ source }: { source: ContractSource }) {
  const hash = new URLSearchParams(location.hash.split("?")[1] ?? ""),
    token = hash.get("convite") ?? "",
    management = hash.get("gestao") ?? "";
  const resource = useResource(
    () =>
      management
        ? Promise.resolve(null)
        : source.request("events", { version: 1, action: "getPublicEvent", token }),
    (v): v is Wire | null =>
      v === null ||
      (object(v) &&
        v.version === 1 &&
        uuid(v.id) &&
        text(v.title, 200) &&
        date(v.startsAt) &&
        object(v.consentPolicy) &&
        v.consentPolicy.version === "v1"),
    [source, token, management],
  );
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [municipality, setMunicipality] = useState(""),
    [topic, setTopic] = useState(""),
    [organization, setOrganization] = useState(""),
    [remember, setRemember] = useState(false),
    [consents, setConsents] = useState({
      participation: false,
      whatsapp: false,
      email: false,
      photos: false,
    }),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [manageToken, setManage] = useState(management),
    [done, setDone] = useState(false),
    [pending, setPending] = useState<Wire | null>(null);
  async function register() {
    if (busy) return;
    setBusy(true);
    const work = pending ?? {
      token,
      registrationId: crypto.randomUUID(),
      name: name.trim(),
      ...(municipality.trim() ? { municipality: municipality.trim() } : {}),
      ...(topic.trim() ? { topic: topic.trim() } : {}),
      ...(organization.trim() ? { organization: organization.trim() } : {}),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
      consentVersion: "v1",
      consents: { ...consents },
    };
    setPending(work);
    try {
      const v = await source.request("events", { version: 1, action: "registerPublic", ...work });
      if (
        !object(v) ||
        v.version !== 1 ||
        !text(v.managementToken, 200) ||
        v.channelOwnership !== "unverified" ||
        v.checkIn !== false ||
        v.registrationId !== work.registrationId
      )
        throw Error();
      if (remember) {
        try {
          localStorage.setItem(
            "stitch-event-fill",
            JSON.stringify({ name, phone, email, municipality, topic, organization }),
          );
        } catch {
          /* Optional local preference only. */
        }
      }
      setManage(v.managementToken);
      setPending(null);
      setDone(true);
      setMessage(
        "Inscrição registrada. Ela não marca presença nem verifica identidade. Guarde seu acesso de gestão.",
      );
    } catch (e) {
      setMessage(failure(e).message);
      if (!failure(e).ambiguous) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(withdraw = false) {
    setBusy(true);
    try {
      const v = await source.request("events", {
        version: 1,
        action: withdraw ? "withdrawRegistration" : "revokeConsent",
        token: manageToken,
        ...(!withdraw ? { purposes: ["whatsapp", "email", "photos"] } : {}),
      });
      if (!object(v) || v.version !== 1 || v.status !== (withdraw ? "withdrawn" : "revoked"))
        throw Error();
      setMessage(
        withdraw
          ? "Inscrição retirada e finalidades revogadas."
          : "Autorizações opcionais revogadas. A participação permanece conforme seu estado anterior.",
      );
    } catch (e) {
      setMessage(failure(e).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="sp-public-registration">
      <header className="sp-public-registration-brand" aria-label="Mandato Prime">
        <span className="sp-public-registration-mark" aria-hidden="true">
          <Landmark />
        </span>
        <span>
          <strong>Mandato Prime</strong>
          <small>Participação cidadã</small>
        </span>
      </header>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <section className="sp-public-registration-event" aria-label="Dados do evento">
            <div className="sp-public-registration-event-meta">
              <span className="sp-public-registration-status">Inscrição aberta</span>
              <span>{displayDate(String(resource.data.startsAt))}</span>
            </div>
            <h1>{String(resource.data.title)}</h1>
            {Boolean(resource.data.location) && <p>{String(resource.data.location)}</p>}
            <div className="sp-public-registration-origin">
              <span aria-hidden="true">◇</span>
              <span>Inscrição vinculada a este evento</span>
            </div>
          </section>
          {!done && !manageToken && (
            <form
              className="sp-public-registration-form sp-console-panel"
              onSubmit={(e) => {
                e.preventDefault();
                register();
              }}
            >
              <div className="sp-public-registration-heading">
                <p className="sp-eyebrow">Credenciamento</p>
                <h2>Seus dados para inscrição</h2>
                <p>Informe seu nome e escolha separadamente as autorizações opcionais.</p>
              </div>
              <details className="sp-local-fill">
                <summary>Preenchimento neste dispositivo · opcional</summary>
                <div className="sp-work-actions">
                  <Button
                    type="button"
                    onClick={() => {
                      try {
                        const raw = localStorage.getItem("stitch-event-fill");
                        if (raw && raw.length < 5000) {
                          const v = JSON.parse(raw);
                          if (v && typeof v === "object") {
                            setName(typeof v.name === "string" ? v.name.slice(0, 200) : "");
                            setPhone(typeof v.phone === "string" ? v.phone.slice(0, 16) : "");
                            setEmail(typeof v.email === "string" ? v.email.slice(0, 254) : "");
                            setMunicipality(
                              typeof v.municipality === "string"
                                ? v.municipality.slice(0, 150)
                                : "",
                            );
                            setTopic(typeof v.topic === "string" ? v.topic.slice(0, 150) : "");
                            setOrganization(
                              typeof v.organization === "string"
                                ? v.organization.slice(0, 200)
                                : "",
                            );
                          }
                        }
                      } catch {
                        setMessage("Preenchimento local indisponível.");
                      }
                    }}
                  >
                    Usar preenchimento guardado
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.removeItem("stitch-event-fill");
                        setRemember(false);
                        setMessage("Preenchimento guardado apagado deste dispositivo.");
                      } catch {
                        setMessage("Não foi possível apagar o preenchimento local.");
                      }
                    }}
                  >
                    Apagar preenchimento guardado
                  </Button>
                </div>
              </details>
              <fieldset disabled={busy || !!pending}>
                <label>
                  <span>
                    Nome completo <em>Obrigatório</em>
                  </span>
                  <Input
                    autoComplete="name"
                    required
                    maxLength={200}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  <span>
                    WhatsApp <em>Opcional</em>
                  </span>
                  <Input
                    autoComplete="tel"
                    type="tel"
                    inputMode="tel"
                    required={consents.whatsapp}
                    pattern={"\\+?[0-9]{10,15}"}
                    maxLength={16}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^+\d]/g, ""))}
                    placeholder="+5511999999999"
                    aria-describedby="sp-public-phone-help"
                  />
                  <small id="sp-public-phone-help">
                    Necessário somente se você autorizar mensagens por WhatsApp.
                  </small>
                </label>
                <label>
                  <span>
                    E-mail <em>Opcional</em>
                  </span>
                  <Input
                    autoComplete="email"
                    type="email"
                    required={consents.email}
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-describedby="sp-public-email-help"
                  />
                  <small id="sp-public-email-help">
                    Necessário somente se você autorizar mensagens por e-mail.
                  </small>
                </label>
              </fieldset>
              <fieldset disabled={busy || !!pending}>
                <label>
                  Município declarado · opcional
                  <Input
                    maxLength={150}
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                  />
                </label>
                <label>
                  Assunto do atendimento · opcional
                  <Input maxLength={150} value={topic} onChange={(e) => setTopic(e.target.value)} />
                </label>
                <label>
                  Organização declarada · opcional
                  <Input
                    maxLength={200}
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                  />
                </label>
                <label className="sp-picker-option">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                  Guardar preenchimento neste dispositivo até eu apagar
                </label>
                <p className="sp-field-hint">
                  Opcional. Em dispositivo compartilhado, outras pessoas podem acessar o
                  preenchimento guardado. Isso não guarda nem concede consentimentos.
                </p>
              </fieldset>
              <fieldset className="sp-public-registration-consents" disabled={busy || !!pending}>
                <legend>Autorizações</legend>
                {Object.entries(consents).map(([key, value]) => (
                  <label key={key} className={key === "participation" ? "is-required" : ""}>
                    <input
                      type="checkbox"
                      required={key === "participation"}
                      checked={value}
                      onChange={(e) => setConsents({ ...consents, [key]: e.target.checked })}
                    />
                    <span>
                      {String((resource.data!.consentPolicy as Wire)[key])}
                      <small>
                        {key === "participation"
                          ? "Obrigatória para participar deste evento"
                          : "Opcional e independente"}
                      </small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <Button
                className="sp-console-primary sp-public-registration-submit"
                type="submit"
                disabled={busy || !consents.participation}
              >
                {busy ? "Registrando…" : pending ? "Conciliar inscrição" : "Confirmar inscrição"}
              </Button>
              <p className="sp-public-registration-privacy">
                Seus contatos são declarados por você e não serão usados para comunicação sem a
                autorização correspondente.
              </p>
            </form>
          )}
        </>
      )}
      {(done || manageToken) && (
        <Button
          onClick={() => {
            try {
              localStorage.removeItem("stitch-event-fill");
              setMessage("Preenchimento guardado apagado deste dispositivo.");
            } catch {
              setMessage("Não foi possível apagar o preenchimento local.");
            }
          }}
        >
          Apagar preenchimento guardado
        </Button>
      )}
      {(done || manageToken) && (
        <section
          className="sp-public-registration-confirmation sp-console-panel"
          aria-live="polite"
        >
          <span className="sp-public-registration-confirmation-icon" aria-hidden="true">
            ✓
          </span>
          <p className="sp-eyebrow">Inscrição registrada</p>
          <h2>{done ? "Sua inscrição foi confirmada" : "Gerencie sua inscrição"}</h2>
          <p>
            {done
              ? "A inscrição não confirma presença nem verifica sua identidade. Apresente-se à equipe do evento para fazer o check-in."
              : "Este acesso permite retirar a inscrição ou revogar autorizações opcionais."}
          </p>
          {manageToken && (
            <>
              <a
                className="sp-public-registration-manage-link"
                href={`/stitch-shell-preview.html#/political/inscricao?gestao=${encodeURIComponent(manageToken)}`}
              >
                Guardar acesso à gestão
              </a>
              <div className="sp-public-registration-manage-actions">
                <Button disabled={busy} className="sp-console-secondary" onClick={() => revoke()}>
                  Revogar autorizações opcionais
                </Button>
                <Button
                  disabled={busy}
                  className="sp-console-secondary"
                  onClick={() => revoke(true)}
                >
                  Retirar inscrição
                </Button>
              </div>
            </>
          )}
        </section>
      )}
      {message && (
        <p role="status" className="sp-public-registration-message">
          {message}
        </p>
      )}
      <footer className="sp-public-registration-footer">
        Mandato Prime <span>·</span> Prévia sintética de inscrição
      </footer>
    </main>
  );
}
