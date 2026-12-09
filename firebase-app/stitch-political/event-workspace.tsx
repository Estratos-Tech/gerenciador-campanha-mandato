import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, Search, QrCode, FileText } from "lucide-react";
import QRCode from "react-qr-code";
import { EventEditor, EventRegistrations, EventPhotos } from "./events";
import { OperationalSurveys } from "./operational-surveys";
import {
  Button,
  Hero,
  Empty,
  Pager,
  WorkModal,
  useCursor,
  useResource,
  ResourceState,
  useOperation,
  OperationState,
} from "./ui";
import { Metric, Tag, Unavailable } from "./layout";
import {
  page,
  validEvent,
  integer,
  hasGrant,
  displayDate,
  text,
  type CabinetEvent,
  type ContractSource,
  type WorkbenchScope,
} from "../../lib/mandato-workbench";
const headings: Record<string, string> = {
  agenda: "Agenda & Gestão de Eventos",
  eventos: "Agenda & Gestão de Eventos",
  portaria: "Credenciamento & Leitura de Entrada",
  comunicacao: "Comunicação Segmentada & Pesquisas",
  acervo: "Acervo de Fotos",
  "qr-evento": "QR de Inscrição do Evento",
  detalhe: "Detalhe do Evento & Acervo",
};
export function EventWorkspace({
  mode,
  source,
  scope,
  surveyPath = '/political/pesquisas',
  preview = true,
}: {
  mode: string;
  source: ContractSource;
  scope: WorkbenchScope;
  surveyPath?: string;
  preview?: boolean;
}) {
  const location = useLocation(),
    navigate = useNavigate(),
    cursor = useCursor(),
    [query, setQuery] = useState(""),
    [activity, setActivity] = useState("all"),
    [editing, setEditing] = useState<string | null>(null),
    [locked, setLocked] = useState(false),
    [refresh, setRefresh] = useState(0);
  const selected = new URLSearchParams(location.search).get("event");
  const list = useResource(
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
  const items =
    list.data?.items.filter(
      (e) =>
        (activity === "all" || e.active === (activity === "active")) &&
        `${e.title} ${e.location}`
          .toLocaleLowerCase("pt-BR")
          .includes(query.toLocaleLowerCase("pt-BR")),
    ) ?? [];
  const id = selected ?? items[0]?.id;
  const agenda = ["agenda", "eventos"].includes(mode);
  const choose = (id: string) =>
    navigate(`${location.pathname}?event=${encodeURIComponent(id)}`, { replace: true });
  const href = (page: string) =>
    `${page === 'agenda' || page === 'eventos' ? '/eventos' : `/eventos/${page}`}${id ? `?event=${encodeURIComponent(id)}` : ""}`;
  return (
    <>
      {mode !== "detalhe" && (
        <Hero
          eyebrow="Atuação Política"
          title={headings[mode] ?? headings.agenda}
          action={
            <div className="sp-work-actions">
              {agenda && hasGrant(scope, "politica.eventos.write") && (
                <Link className="stitch-button" to={href("portaria")}>
                  Portaria & Check-in
                </Link>
              )}
              {(agenda || mode === "comunicacao") && hasGrant(scope, "politica.eventos.write") && (
                <Button className="sp-console-primary" onClick={() => setEditing("new")}>
                  Novo evento
                </Button>
              )}
            </div>
          }
        >
          {agenda
            ? "Prepare a visita, consulte o contexto do evento e acompanhe os registros do gabinete."
            : mode === "portaria"
              ? "Consulte os inscritos e registre a entrada manual. Inscrição e check-in são registros internos independentes."
              : mode === "acervo"
                ? "Consulte o acervo privado de cada evento, com origem e autorização preservadas."
                : mode === "comunicacao"
                  ? "Selecione inscrições e prepare avisos operacionais. Pesquisas e consentimentos têm finalidades próprias."
                  : "Informações e registros autorizados deste evento."}
        </Hero>
      )}
      <ResourceState {...list} />
      {agenda ? (
        <>
          <section className="sp-console-panel sp-agenda-filters">
            <div className="sp-suggestions">
              {[
                ["all", "Todos"],
                ["active", "Ativos"],
                ["inactive", "Inativos"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={activity === value}
                  onClick={() => setActivity(value)}
                >
                  {label} nesta página
                </button>
              ))}
            </div>
            <label className="sp-quick-search">
              <Search aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar evento nesta página"
                className="stitch-input"
                placeholder="Buscar evento ou local…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </section>
          <div className="sp-event-layout">
            <aside className="sp-stack">
              <div className="sp-event-list">
                {items.map((e) => (
                  <button
                    key={e.id}
                    className="sp-event-item"
                    aria-pressed={id === e.id}
                    onClick={() => choose(e.id)}
                  >
                    <div className="sp-event-card-meta">
                      <Tag tone={e.active ? "attention" : ""}>{e.active ? "Ativo" : "Inativo"}</Tag>
                      <span>{displayDate(e.startsAt)}</span>
                    </div>
                    <strong>{e.title}</strong>
                    <span>{e.location || "Local não informado"}</span>
                  </button>
                ))}
              </div>
              {list.data && (
                <Pager
                  {...cursor}
                  next={list.data.nextAfterId}
                  onNext={() => cursor.next(list.data!.nextAfterId!)}
                  onBack={cursor.previous}
                  label="eventos"
                />
              )}
            </aside>
            <div>
              {id ? (
                <EventSurface
                  key={`${id}:${refresh}`}
                  id={id}
                  mode="overview"
                  source={source}
                  scope={scope}
                  href={href}
                  onEdit={() => setEditing(id)}
                  surveyPath={surveyPath}
                  preview={preview}
                />
              ) : (
                !list.loading && (
                  <Empty title="Nenhum evento neste recorte">
                    Ajuste a busca ou consulte a próxima página.
                  </Empty>
                )
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <section className="sp-event-context">
            <label className="sp-console-field">
              Evento autorizado
              <select
                aria-label="Evento autorizado"
                className="sp-native-field"
                value={id ?? ""}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="" disabled>
                  Escolha um evento
                </option>
                {id && !list.data?.items.some((e) => e.id === id) && (
                  <option value={id}>Evento selecionado</option>
                )}
                {list.data?.items.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
            </label>
            {list.data && (
              <Pager
                {...cursor}
                next={list.data.nextAfterId}
                onNext={() => cursor.next(list.data!.nextAfterId!)}
                onBack={cursor.previous}
                label="opções de evento"
              />
            )}
          </section>
          {id ? (
            <EventSurface
              key={`${mode}:${id}:${refresh}`}
              id={id}
              mode={mode}
              source={source}
              scope={scope}
              href={href}
              onEdit={() => setEditing(id)}
              surveyPath={surveyPath}
              preview={preview}
            />
          ) : (
            !list.loading && (
              <Empty title="Nenhum evento disponível">
                Cadastre um evento ou consulte outra página.
              </Empty>
            )
          )}
        </>
      )}
      {editing && (
        <WorkModal
          title={editing === "new" ? "Novo Evento na Agenda" : "Editar Evento"}
          description="Dados administrativos declarados pelo gabinete."
          origin={null}
          canClose={!locked}
          onClose={() => {
            setEditing(null);
            setRefresh((v) => v + 1);
          }}
        >
          <EventEditor
            id={editing}
            source={source}
            scope={scope}
            onLockedChange={setLocked}
            onSaved={(id) => {
              setEditing(null);
              setRefresh((v) => v + 1);
              navigate(mode === "comunicacao"
                ? `/eventos/comunicacao?event=${encodeURIComponent(id)}`
                : `/eventos/detalhe?event=${encodeURIComponent(id)}`);
            }}
          />
        </WorkModal>
      )}
    </>
  );
}
function EventSurface({
  id,
  mode,
  source,
  scope,
  href,
  onEdit,
  surveyPath,
  preview,
}: {
  id: string;
  mode: string;
  source: ContractSource;
  scope: WorkbenchScope;
  href: (page: string) => string;
  onEdit: () => void;
  surveyPath: string;
  preview: boolean;
}) {
  const data = useResource(
    () => source.request("events", { version: 1, action: "getEvent", eventId: id }),
    (v): v is CabinetEvent =>
      validEvent(v) && v.id === id && integer(v.registrationCount) && integer(v.checkInCount),
    [source, id],
  );
  const [tab, setTab] = useState("context"),
    [statsRevision, setStatsRevision] = useState(0);
  const e = data.data;
  return (
    <>
      <ResourceState {...data} />
      {e && (
        <>
          {mode === "overview" ? (
            <section className="sp-console-panel sp-event-overview">
              <div className="sp-subhead">
                <div>
                  <Tag tone="attention">{e.active ? "Evento ativo" : "Evento inativo"}</Tag>
                  <h2>{e.title}</h2>
                  <p className="sp-field-hint">
                    {displayDate(e.startsAt)} · {e.location}
                  </p>
                </div>
                {hasGrant(scope, "politica.eventos.write") && (
                  <Button onClick={onEdit}>Editar evento</Button>
                )}
              </div>
              <div className="sp-work-tabs" role="group" aria-label="Seções do evento">
                {[
                  ["context", "Preparação & Contexto"],
                  ["registrations", "Inscrições"],
                  ["photos", "Acervo"],
                ].map(([v, label]) => (
                  <Button key={v} aria-pressed={v === tab} onClick={() => setTab(v)}>
                    {label}
                  </Button>
                ))}
              </div>
              {tab === "context" ? (
                <>
                  <div className="sp-context-grid">
                    {[
                      ["Solicitante & contato local", e.requester],
                      ["Responsável no gabinete", e.officeResponsible],
                      ["Equipe / assessores declarados", e.assessors],
                      ["Referências de emendas declaradas", e.amendmentReferences],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <h3>{label}</h3>
                        <p>{value || "Não informado"}</p>
                      </div>
                    ))}
                  </div>
                  <p className="sp-field-hint">
                    Referências textuais são declarações administrativas; não comprovam vínculo ou
                    execução financeira.
                  </p>
                  <div className="sp-panel-actions">
                    <Link className="stitch-button" to={href("detalhe")}>
                      Abrir detalhe do evento
                    </Link>
                    <Link className="stitch-button" to={href("qr-evento")}>
                      QR de inscrição
                    </Link>
                  </div>
                </>
              ) : tab === "registrations" ? (
                <EventRegistrations
                  eventId={id}
                  source={source}
                  scope={scope}
                  write={hasGrant(scope, "politica.eventos.write")}
                />
              ) : (
                <EventPhotos
                  eventId={id}
                  source={source}
                  write={hasGrant(scope, "politica.eventos.write")}
                />
              )}
            </section>
          ) : mode === "portaria" ? (
            <>
              <PortariaMetrics source={source} id={id} revision={statsRevision} />
              <div className="sp-split">
                <section className="sp-console-panel sp-stack">
                  <div className="sp-subhead">
                    <h2>Validar QR de Entrada</h2>
                    <Tag>Indisponível</Tag>
                  </div>
                  <Unavailable title="Leitura de credencial individual">
                    O contrato atual permite check-in manual pela inscrição; não há leitor de QR
                    individual disponível.
                  </Unavailable>
                </section>
                <section className="sp-console-panel sp-stack">
                  <h2>QR de Inscrição no Evento</h2>
                  <EventInvite event={e} source={source} scope={scope} compact preview={preview} />
                </section>
              </div>
              <section className="sp-console-panel sp-stack">
                <h2>Lista de Inscritos & Check-in Manual</h2>
                <EventRegistrations
                  eventId={id}
                  source={source}
                  scope={scope}
                  write={hasGrant(scope, "politica.eventos.write")}
                  mode="checkin"
                  onCheckIn={() => setStatsRevision((v) => v + 1)}
                />
              </section>
            </>
          ) : mode === "acervo" ? (
            <EventPhotos
              eventId={id}
              source={source}
              write={hasGrant(scope, "politica.eventos.write")}
            />
          ) : mode === "comunicacao" ? (
            <div className="sp-stack">
              <div className="sp-subhead"><h2>{e.title}</h2><Tag>{e.active ? "Evento ativo" : "Evento inativo"}</Tag></div>
              {hasGrant(scope, "politica.eventos.write") && (
                <div className="sp-work-actions"><Button onClick={onEdit}>Editar evento</Button></div>
              )}
              <EventRegistrations
                eventId={id}
                source={source}
                scope={scope}
                write={false}
                mode="communication"
                surveyPath={surveyPath}
              />
              <OperationalSurveys key={id} eventId={id} source={source} scope={scope} />
              {hasGrant(scope, "politica.eventos.write") && (
                <section className="sp-console-panel sp-stack">
                  <h2>Convite público do evento</h2>
                  <EventInvite event={e} source={source} scope={scope} preview={preview} />
                </section>
              )}
            </div>
          ) : mode === "qr-evento" ? (
            <section className="sp-console-panel sp-qr-focus">
              <h2>{e.title}</h2>
              <EventInvite event={e} source={source} scope={scope} preview={preview} />
            </section>
          ) : (
            <>
              <section className="sp-console-panel">
                <div className="sp-subhead">
                  <div>
                    <Tag tone="success">{e.active ? "Ativo" : "Inativo"}</Tag>
                    <h1>{e.title}</h1>
                    <p>
                      <CalendarDays aria-hidden="true" /> {displayDate(e.startsAt)} · {e.location}
                    </p>
                  </div>
                  <Tag>
                    {e.registrationCount} inscrições · {e.checkInCount} check-ins
                  </Tag>
                </div>
                <div className="sp-work-actions">
                  <Link className="stitch-button" to={href("agenda")}>
                    Voltar à Agenda
                  </Link>
                  {hasGrant(scope, "politica.eventos.write") && (
                    <Link className="stitch-button" to={href("portaria")}>
                      Portaria & Check-in
                    </Link>
                  )}
                  <Button disabled title="Operação versionada de anotações ainda indisponível">
                    <FileText aria-hidden="true" />
                    Anotações do Evento
                  </Button>
                  {hasGrant(scope, "politica.eventos.write") && (
                    <Button onClick={onEdit}>Editar evento</Button>
                  )}
                </div>
              </section>
              <div className="sp-split">
                <section className="sp-stack">
                  <h2>Acervo do evento</h2>
                  <EventPhotos
                    eventId={id}
                    source={source}
                    write={hasGrant(scope, "politica.eventos.write")}
                  />
                </section>
                <aside className="sp-console-panel sp-stack">
                  <h2>Contexto & Organização</h2>
                  <p>Solicitante: {e.requester || "Não informado"}</p>
                  <p>Responsável: {e.officeResponsible || "Não informado"}</p>
                  <Unavailable title="Álbuns e marcações">
                    Subálbuns, seleção sensível e pessoas marcadas aguardam operação própria.
                  </Unavailable>
                  <Link className="stitch-button" to={href("qr-evento")}>
                    QR de inscrição
                  </Link>
                </aside>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
function PortariaMetrics({
  source,
  id,
  revision,
}: {
  source: ContractSource;
  id: string;
  revision: number;
}) {
  const value = useResource(
    () => source.request("events", { version: 1, action: "getEvent", eventId: id }),
    (v): v is CabinetEvent =>
      validEvent(v) && v.id === id && integer(v.registrationCount) && integer(v.checkInCount),
    [source, id, revision],
  );
  return (
    <div className="sp-kpis" aria-live="polite">
      <Metric label="Inscrições cumulativas" value={value.data?.registrationCount ?? "—"}>
        Contagem interna do evento.
      </Metric>
      <Metric label="Check-ins registrados" value={value.data?.checkInCount ?? "—"}>
        Posição reconsultada após confirmação.
      </Metric>
      <Metric label="Aguardando entrada" value="—">
        Sem total de inscrições ativas não é possível calcular.
      </Metric>
      {value.error && <p role="alert">{value.error}</p>}
    </div>
  );
}
export function EventInvite({
  event,
  source,
  scope,
  compact = false,
  preview = true,
}: {
  event: CabinetEvent;
  source: ContractSource;
  scope: WorkbenchScope;
  compact?: boolean;
  preview?: boolean;
}) {
  const [invite, setInvite] = useState<{ token: string; expiresAt: string } | null>(null);
  const operation = useOperation(source, "events", (r) => {
    if (!text(r.token, 5000) || typeof r.expiresAt !== "string") throw Error();
    setInvite({ token: r.token, expiresAt: r.expiresAt });
  });
  const href = invite
    ? `/eventos/inscricao?convite=${encodeURIComponent(invite.token)}`
    : "";
  return (
    <div className="sp-stack sp-invite">
      {!compact && <h3>Inscrição pública via QR</h3>}
      <div className="sp-qr-frame">
        {invite ? (
          <QRCode value={`${window.location.origin}${href}`} size={compact ? 144 : 192} />
        ) : (
          <QrCode aria-hidden="true" />
        )}
      </div>
      <p className="sp-field-hint">
        {invite
          ? preview ? "Convite sintético · válido nesta sessão." : "Convite válido até o vencimento indicado."
          : "Gere o convite para disponibilizar o formulário de inscrição."}
      </p>
      <Button
        className="sp-console-primary"
        disabled={
          operation.locked ||
          !hasGrant(scope, "politica.eventos.write") ||
          !event.active ||
          !event.publicRegistrationEnabled
        }
        onClick={() =>
          operation.run({
            action: "createInvite",
            eventId: event.id,
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
          })
        }
      >
        Gerar convite de inscrição
      </Button>
      {!event.publicRegistrationEnabled && (
        <p className="sp-field-hint">Inscrição pública desativada neste evento.</p>
      )}
      <OperationState operation={operation} />
      {invite && (
        <>
          <Link className="sp-work-link" to={href}>
            Abrir formulário do convite
          </Link>
          <small>Expira em {displayDate(invite.expiresAt)}. Não é credencial de presença.</small>
        </>
      )}
    </div>
  );
}
