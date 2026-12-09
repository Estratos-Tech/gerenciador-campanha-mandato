import { useState } from "react";
import QRCode from "react-qr-code";
import { Plus, CalendarDays } from "lucide-react";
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
} from "@/lib/mandato-workbench";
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
        title="Cada encontro tem sua história."
        action={
          write &&
          !resource.denied && (
            <Button
              className="mp-console-primary"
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
          <div className="mp-work-grid">
            {resource.data.items.map((ev) => (
              <article key={ev.id} className="mp-console-panel mp-work-card">
                <CalendarDays />
                <SemanticText tone={ev.active ? "information" : "neutral"}>
                  {ev.active ? "Ativo" : "Inativo"}
                </SemanticText>
                <h2>{ev.title}</h2>
                <p>{displayDate(ev.startsAt)}</p>
                <p>{ev.location || "Local não informado"}</p>
                <Button
                  className="mp-console-secondary"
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
function EventEditor({
  id,
  source,
  scope,
}: {
  id: string;
  source: ContractSource;
  scope: WorkbenchScope;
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
}: {
  original: CabinetEvent | null;
  source: ContractSource;
  scope: WorkbenchScope;
}) {
  const [id] = useState(() => original?.id ?? crypto.randomUUID()),
    [revision, setRevision] = useState(original?.revision ?? 0),
    [title, setTitle] = useState(original?.title ?? ""),
    [start, setStart] = useState(localTime(original?.startsAt)),
    [end, setEnd] = useState(localTime(original?.endsAt)),
    [location, setLocation] = useState(original?.location ?? ""),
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
    });
  if (operation.denied)
    return <Empty title="Acesso revogado">Os dados do evento foram removidos.</Empty>;
  return (
    <>
      <div className="mp-work-tabs" role="group" aria-label="Seções do evento">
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
            className="mp-console-secondary"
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
            className="mp-work-form"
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
                },
              });
            }}
          >
            <fieldset disabled={!write || operation.locked} className="mp-work-form">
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
                <Button className="mp-console-primary" type="submit">
                  Salvar evento
                </Button>
              )}
            </fieldset>
          </form>
          {original && (
            <p className="mp-field-hint">
              {original.registrationCount} inscrições cumulativas · {original.checkInCount}{" "}
              check-ins internos na posição consultada. Revisão {revision}.
            </p>
          )}
          {revision > 0 && write && active && publicEnabled && (
            <section className="mp-work-section">
              <h2>Convite público</h2>
              <p>
                Token opaco válido por 24 horas, vinculado ao emissor e à revisão atual do evento.
              </p>
              <Button
                className="mp-console-secondary"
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
                    className="mp-work-link"
                    href={`/inscricao#convite=${encodeURIComponent(String(invite.token))}`}
                    onClick={(e) => {
                      e.preventDefault();
                      history.pushState(null, "", e.currentTarget.href);
                      window.dispatchEvent(new Event("prime:navigate"));
                    }}
                  >
                    Abrir formulário do convite
                  </a>
                  <div
                    style={{
                      background: "white",
                      padding: 12,
                      width: "fit-content",
                      borderRadius: 12,
                    }}
                  >
                    <QRCode
                      size={160}
                      value={`${window.location.origin}/inscricao#convite=${encodeURIComponent(String(invite.token))}`}
                      title="QR do convite sintético"
                    />
                  </div>
                  <p className="mp-field-hint">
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
function EventRegistrations({
  eventId,
  source,
  write,
  scope,
}: {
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
    [checked, setChecked] = useState<string[]>([]);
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
  return (
    <>
      <ResourceState {...resource} />
      <p className="mp-field-hint">
        Identificação autodeclarada e titularidade dos canais não verificada. A lista não expõe
        contatos.
      </p>
      <div className="mp-work-list">
        {resource.data?.items.map((r) => (
          <article key={r.id}>
            <div className="mp-work-row">
              <div>
                <strong>{r.name}</strong>
                <p>
                  {r.state === "registered" ? "Inscrição ativa" : "Inscrição retirada"} · identidade
                  declarada
                </p>
              </div>
              <div className="mp-work-actions">
                {canNotice && (
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`Selecionar ${r.name} para aviso`}
                      disabled={noticeBusy || !!noticePending}
                      checked={selected.includes(r.id)}
                      onChange={(e) =>
                        setSelected((s) =>
                          e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id),
                        )
                      }
                    />
                    Selecionar
                  </label>
                )}
                {write && r.state === "registered" && (
                  <Button
                    className="mp-console-secondary"
                    disabled={operation.locked || checked.includes(r.id)}
                    onClick={() =>
                      operation.run({ action: "checkIn", eventId, registrationId: r.id })
                    }
                  >
                    {checked.includes(r.id) ? "Check-in confirmado" : "Registrar check-in"}
                  </Button>
                )}
              </div>
            </div>
          </article>
        ))}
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
      {canNotice && (
        <section className="mp-work-section">
          <h2>Preparar aviso operacional</h2>
          <p>
            Selecione até 20 inscrições. Preparação não envia mensagens; transporte não configurado.
          </p>
          <label className="mp-console-field">
            Canal do aviso
            <select
              disabled={!!noticePending || noticeBusy}
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
              <option value="email">E-mail</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </label>
          <Button
            className="mp-console-secondary"
            disabled={noticeBusy || (!noticePending && (!selected.length || selected.length > 20))}
            onClick={prepare}
          >
            {noticePending ? "Conciliar mesma preparação" : "Preparar aviso"}
          </Button>
          {noticeError && <p role="alert">{noticeError}</p>}
          {notice && (
            <>
              <SemanticText as="p" tone="attention">
                {notice.state === "cancelled" ? "Preparação cancelada" : "Aviso preparado"} · nenhum
                envio realizado.
              </SemanticText>
              <p>
                Elegibilidade restrita à inscrição: {String((notice.counts as Wire).eligible ?? 0)}{" "}
                aptas · {String((notice.counts as Wire).ownership_unverified ?? 0)} com titularidade
                não verificada. Estado do evento:{" "}
                {notice.eventState === "active"
                  ? "ativo"
                  : notice.eventState === "changed"
                    ? "alterado"
                    : "inativo"}
                .
              </p>
              <p>
                {String((notice.counts as Wire).consent_unavailable ?? 0)} sem consentimento
                disponível · {String((notice.counts as Wire).contact_unavailable ?? 0)} sem contato
                disponível.
              </p>
              <p>Transporte: não configurado.</p>
              <Button onClick={refreshNotice} disabled={noticeBusy}>
                Atualizar elegibilidade
              </Button>
              {notice.state !== "cancelled" && (
                <Button onClick={cancel} disabled={noticeBusy}>
                  Cancelar preparação
                </Button>
              )}
            </>
          )}
        </section>
      )}
    </>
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
function EventPhotos({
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
            ? "Informe de 1 a 20 IDs distintos de inscrições autorizadas."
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
    <>
      <ResourceState {...resource} />
      <p className="mp-field-hint">
        Acervo privado. Busca facial não suportada. Links de download exigem consentimentos atuais e
        expiram em até 60 segundos.
      </p>
      {resource.data?.items.map((p) => (
        <article className="mp-work-section" key={String(p.id)}>
          <strong>Foto · {String(p.mime)}</strong>
          <p>
            {Math.ceil(Number(p.size) / 1024)} KiB · {displayDate(String(p.createdAt))} · declaração
            do operador
          </p>
          <Button className="mp-console-secondary" onClick={() => download(String(p.id))}>
            Solicitar link privado
          </Button>
        </article>
      ))}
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
      {write && !resource.denied && (
        <form
          className="mp-work-form mp-work-section"
          onSubmit={(e) => {
            e.preventDefault();
            upload();
          }}
        >
          <fieldset className="mp-work-form" disabled={busy || !!pending}>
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
              <label>
                IDs das inscrições com autorização de imagem
                <textarea value={ids} onChange={(e) => setIds(e.target.value)} required />
              </label>
            )}
          </fieldset>
          <Button
            className="mp-console-primary"
            disabled={busy || (!file && !pending)}
            type="submit"
          >
            {pending ? "Conciliar mesmo upload" : "Adicionar foto ao acervo"}
          </Button>
        </form>
      )}
      {error && <p role="status">{error}</p>}
    </>
  );
}
export function PublicRegistrationPage({ source }: { source: ContractSource }) {
  const hash = new URLSearchParams(location.hash.slice(1)),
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
    <main className="mp-public-registration">
      <header className="mp-public-registration-brand" aria-label="Mandato Prime">
        <span className="mp-public-registration-mark" aria-hidden="true">MP</span>
        <span><strong>Mandato Prime</strong><small>Participação cidadã</small></span>
      </header>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <section className="mp-public-registration-event" aria-label="Dados do evento">
            <div className="mp-public-registration-event-meta">
              <span className="mp-public-registration-status">Inscrição aberta</span>
              <span>{displayDate(String(resource.data.startsAt))}</span>
            </div>
            <h1>{String(resource.data.title)}</h1>
            {resource.data.location && <p>{String(resource.data.location)}</p>}
            <div className="mp-public-registration-origin">
              <span aria-hidden="true">◇</span>
              <span>Inscrição vinculada a este evento</span>
            </div>
          </section>
          {!done && !manageToken && (
            <form
              className="mp-public-registration-form mp-console-panel"
              onSubmit={(e) => {
                e.preventDefault();
                register();
              }}
            >
              <div className="mp-public-registration-heading">
                <p className="mp-eyebrow">Credenciamento</p>
                <h2>Seus dados para inscrição</h2>
                <p>Informe seu nome e escolha separadamente as autorizações opcionais.</p>
              </div>
              <fieldset disabled={busy || !!pending}>
                <label>
                  <span>Nome completo <em>Obrigatório</em></span>
                  <Input
                    autoComplete="name"
                    required
                    maxLength={200}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  <span>WhatsApp <em>Opcional</em></span>
                  <Input
                    autoComplete="tel"
                    type="tel"
                    inputMode="tel"
                    required={consents.whatsapp}
                    pattern="\\+?[0-9]{10,15}"
                    maxLength={16}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^+\d]/g, ""))}
                    placeholder="+5511999999999"
                    aria-describedby="mp-public-phone-help"
                  />
                  <small id="mp-public-phone-help">Necessário somente se você autorizar mensagens por WhatsApp.</small>
                </label>
                <label>
                  <span>E-mail <em>Opcional</em></span>
                  <Input
                    autoComplete="email"
                    type="email"
                    required={consents.email}
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-describedby="mp-public-email-help"
                  />
                  <small id="mp-public-email-help">Necessário somente se você autorizar mensagens por e-mail.</small>
                </label>
              </fieldset>
              <fieldset className="mp-public-registration-consents" disabled={busy || !!pending}>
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
                      <small>{key === "participation" ? "Obrigatória para participar deste evento" : "Opcional e independente"}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <Button
                className="mp-console-primary mp-public-registration-submit"
                type="submit"
                disabled={busy || !consents.participation}
              >
                {busy ? "Registrando…" : pending ? "Conciliar inscrição" : "Confirmar inscrição"}
              </Button>
              <p className="mp-public-registration-privacy">Seus contatos são declarados por você e não serão usados para comunicação sem a autorização correspondente.</p>
            </form>
          )}
        </>
      )}
      {(done || manageToken) && (
        <section className="mp-public-registration-confirmation mp-console-panel" aria-live="polite">
          <span className="mp-public-registration-confirmation-icon" aria-hidden="true">✓</span>
          <p className="mp-eyebrow">Inscrição registrada</p>
          <h2>{done ? "Sua inscrição foi confirmada" : "Gerencie sua inscrição"}</h2>
          <p>{done ? "A inscrição não confirma presença nem verifica sua identidade. Apresente-se à equipe do evento para fazer o check-in." : "Este acesso permite retirar a inscrição ou revogar autorizações opcionais."}</p>
          {manageToken && (
            <>
              <a className="mp-public-registration-manage-link" href={`/inscricao#gestao=${encodeURIComponent(manageToken)}`}>
                Guardar acesso à gestão
              </a>
              <div className="mp-public-registration-manage-actions">
                <Button disabled={busy} className="mp-console-secondary" onClick={() => revoke()}>
                  Revogar autorizações opcionais
                </Button>
                <Button disabled={busy} className="mp-console-secondary" onClick={() => revoke(true)}>
                  Retirar inscrição
                </Button>
              </div>
            </>
          )}
        </section>
      )}
      {message && <p role="status" className="mp-public-registration-message">{message}</p>}
      <footer className="mp-public-registration-footer">Mandato Prime <span>·</span> Canal oficial do mandato</footer>
    </main>
  );
}
