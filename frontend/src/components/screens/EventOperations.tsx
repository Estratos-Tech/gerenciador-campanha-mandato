"use client";
import {
  SpatialAlert,
  SpatialBadge,
  SpatialButton,
  SpatialDialog,
  SpatialEmptyState,
  SpatialMetricCard,
  SpatialPanel,
} from "@/design-system";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ScanQrCode,
  Search,
  Upload,
  ZoomIn,
} from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
import { ConsultationDialog } from "@/components/ui/ConsultationDialog";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { generateOperationId } from "@/lib/backend/callables";
import {
  confirmEntry,
  eventDetails,
  eventPage,
  photoLink,
  prepareUpload,
  type EventDetails,
  type EventPhoto,
  type EventSummary,
  type Registration,
} from "@/lib/backend/event-operations";

const card =
  "rounded-lg bg-light-surface dark:bg-dark-surface shadow-soft-premium atomic-border";
const primary =
  "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-soft-btn text-label-sm font-semibold disabled:opacity-50";
const secondary =
  "inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-light-primary dark:text-dark-primary text-label-sm font-semibold";
const badge =
  "inline-flex px-2 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm";
const muted =
  "text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant";
const heading =
  "font-headline text-headline-md md:text-headline-lg break-words";
const border = "border-light-outline-variant dark:border-dark-outline-variant";
const date = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });

function usePage<T>(
  action: "listPhotos" | "listEvents" | "listRegistrations",
  eventId: string,
  showEmpty = true,
) {
  const [stack, setStack] = useState<(string | null)[]>([null]);
  const cursor = stack.at(-1) ?? null;
  const query = useQuery({
    queryKey: ["event-operations", eventId, action, cursor],
    queryFn: () => eventPage<T>(action, eventId, cursor),
  });
  const next = query.data?.nextAfterId;
  const pages = (
    <SpatialPagination
      label="Paginação"
      page={stack.length}
      nextDisabled={!next || query.isError}
      pending={query.isFetching}
      onPageChange={(n) =>
        setStack(
          n < stack.length
            ? stack.slice(0, -1)
            : next
              ? [...stack, next]
              : stack,
        )
      }
    />
  );
  const status = query.isError ? (
    <Retry retry={() => void query.refetch()} />
  ) : query.isPending ? (
    <LoadingIndicator compact>Carregando registros…</LoadingIndicator>
  ) : showEmpty && !query.data.items.length ? (
    <p className={muted}>Nenhum registro nesta página.</p>
  ) : null;
  return {
    items: query.isError ? [] : (query.data?.items ?? []),
    pages,
    status,
    reset: () => setStack([null]),
  };
}

function Retry({ retry }: { retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 p-3 text-body-sm"
    >
      Não foi possível carregar os dados.{" "}
      <SpatialButton variant="secondary" className={secondary} onClick={retry}>
        Tentar novamente
      </SpatialButton>
    </div>
  );
}

function SelectEvent({ gate }: { gate: boolean }) {
  const page = usePage<EventSummary>("listEvents", "");
  return (
    <section className={card + " grid gap-4 p-gutter-md"}>
      <h1 className={heading}>
        {gate ? "Portaria & Check-in" : "Acervo de Fotos"}
      </h1>
      <p>Selecione um evento</p>
      {page.status}
      {!page.status && !page.items.length && (
        <SpatialEmptyState
          title="Nenhum evento disponível"
          description="Não há eventos autorizados para selecionar neste momento."
        />
      )}
      {page.items.map((e) => (
        <Link
          key={e.id}
          href={`/eventos/${gate ? "portaria" : "acervo"}?event=${encodeURIComponent(e.id)}`}
          className={secondary + " justify-between"}
        >
          {e.title} · {date(e.startsAt)}
          <ArrowRight size={16} />
        </Link>
      ))}
      {page.pages}
      <Link href="/eventos" className={muted}>
        Voltar à agenda de eventos
      </Link>
    </section>
  );
}

function EventRoute({ id, gate }: { id: string; gate: boolean }) {
  const { hasPermission, sessionRevoked } = useMandato();
  const allowed =
    !sessionRevoked &&
    hasPermission("politica.eventos.read") &&
    (!gate || hasPermission("politica.eventos.write"));
  const query = useQuery({
    queryKey: ["event-operations", id, "details"],
    queryFn: () => eventDetails(id),
    enabled: allowed && !!id,
  });
  const event = query.isError ? undefined : query.data;
  const back = id
    ? "/eventos/detalhe?event=" + encodeURIComponent(id)
    : "/eventos";
  const content = !allowed ? (
    <p role="alert">Acesso indisponível</p>
  ) : !id ? (
    <SelectEvent gate={gate} />
  ) : query.isError ? (
    <Retry retry={() => void query.refetch()} />
  ) : !event ? (
    <LoadingIndicator compact>Carregando evento…</LoadingIndicator>
  ) : gate ? (
    <Gate event={event} />
  ) : (
    <Gallery
      event={event}
      back={back}
      write={hasPermission("politica.eventos.write")}
    />
  );
  return content;
}

function Operations({ gate }: { gate: boolean }) {
  const params = useSearchParams();
  const id = params.get("event") || params.get("eventId") || "";
  return <EventRoute key={id} id={id} gate={gate} />;
}
export function AcervoFotosView() {
  return <Operations gate={false} />;
}
export function PortariaNominalView() {
  return <Operations gate />;
}

function SearchPage({
  value,
  change,
}: {
  value: string;
  change: (value: string) => void;
}) {
  return (
    <label
      className={
        "flex items-center gap-2 rounded border px-3 py-2 w-full sm:w-80 " +
        border
      }
    >
      <Search size={16} />
      <input
        type="search"
        aria-label="Buscar inscritos nesta página"
        className="min-w-0 flex-1 bg-transparent text-body-sm"
        value={value}
        onChange={(e) => change(e.target.value)}
        placeholder="Buscar por nome ou código nesta página"
      />
    </label>
  );
}
function matches(r: Registration, search: string) {
  return (r.name + " " + r.id)
    .toLocaleLowerCase("pt-BR")
    .includes(search.trim().toLocaleLowerCase("pt-BR"));
}

function Gate({ event }: { event: EventDetails }) {
  const client = useQueryClient();
  const page = usePage<Registration>("listRegistrations", event.id, false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Registration | null>(null);
  const [receipt, setReceipt] = useState<{ checkedAt: string; operationId: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const operations = useRef(new Map<string, string>());
  const rows = page.items.filter((r) => matches(r, search));
  async function checkIn(r: Registration) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const op = operations.current.get(r.id) ?? generateOperationId();
    operations.current.set(r.id, op);
    try {
      const checkedAt = await confirmEntry(event.id, r.id, op);
      setReceipt({ checkedAt, operationId: op });
      await client.invalidateQueries({
        queryKey: ["event-operations", event.id],
      });
      void client.invalidateQueries({
        queryKey: ["mandato-events", "detail", event.id],
      });
    } catch {
      setError(
        "Entrada não confirmada. Confira a inscrição e tente novamente.",
      );
      await client.invalidateQueries({
        queryKey: ["event-operations", event.id],
      });
      void client.invalidateQueries({
        queryKey: ["mandato-events", "detail", event.id],
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const count = event.registrationCount,
    present = event.checkInCount;
  const metrics: Array<[string, number | string, string, string]> = [
    ["Inscrições", count, "Total acumulado", ""],
    [
      "Check-ins realizados",
      present,
      count
        ? ((100 * present) / count).toLocaleString("pt-BR", {
            maximumFractionDigits: 1,
          }) + "% das inscrições"
        : "Sem inscrições",
      "text-light-secondary dark:text-dark-secondary",
    ],
    [
      "Aguardando entrada",
      event.waitingCount ??
        (page.status
          ? "—"
          : page.items.filter((r) => r.state === "registered" && !r.checkedAt)
              .length),
      event.waitingCount == null ? "Nesta página" : "Pendentes na portaria",
      "text-light-primary dark:text-dark-primary",
    ],
  ];
  return (
    <>
      <section aria-label="Resumo de presença nominal do evento" className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-1 max-w-prose">
          <SpatialBadge tone="neutral" className="self-start">QR desabilitado</SpatialBadge>
          <h1 className={heading}>{event.title}</h1>
          <p className={muted}>{event.location} · {date(event.startsAt)}</p>
          <p className={muted}>
            Portaria &amp; Check-in nominal. Confirme a entrada dos
            participantes pela lista de inscritos com emissão imediata de
            recibo.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-gutter-md">
          {metrics.map(([label, value, help, color]) => (
            <SpatialMetricCard
              key={label}
              label={label}
              value={<span className={color}>{value}</span>}
              detail={help}
            />
          ))}
        </div>
      </section>
      <SpatialPanel
        aria-label="Status do leitor de QR"
        className="rounded-lg bg-light-surface-variant/60 dark:bg-dark-surface-variant/50 p-3.5 md:p-gutter-md atomic-border flex flex-wrap items-center justify-between gap-3 opacity-85"
      >
        <div className="flex items-center gap-3">
          <ScanQrCode aria-hidden="true" className="size-10 p-2 rounded bg-light-surface dark:bg-dark-surface shrink-0" />
          <div>
            <h2 className="font-headline text-title-md">
              Leitura por QR desabilitada
            </h2>
            <p className={muted}>
              Neste modo de portaria, utilize exclusivamente a confirmação
              nominal abaixo.
            </p>
          </div>
        </div>
        <SpatialButton variant="secondary" className={secondary + " opacity-60"} disabled>
          Leitor QR desabilitado
        </SpatialButton>
      </SpatialPanel>
      {!event.active && (
        <SpatialAlert tone="warning" title="Evento inativo">
          A confirmação de entrada está indisponível para este evento.
        </SpatialAlert>
      )}
      <SpatialPanel aria-label="Lista de inscritos para check-in nominal" className={card + " overflow-hidden"}>
        <div
          className={
            "p-3.5 md:p-gutter-md border-b flex flex-wrap items-center justify-between gap-3 " +
            border
          }
        >
          <h2 className="font-headline text-title-md">Inscritos no evento</h2>
          <SearchPage value={search} change={setSearch} />
        </div>
        {page.status}
        {!page.status && !rows.length && (
          <SpatialEmptyState
            title={search ? "Nenhum inscrito encontrado" : "Nenhum inscrito nesta página"}
            description={search ? "Ajuste a busca ou avance para outra página." : "Não há inscrições disponíveis neste recorte."}
          />
        )}
        {rows.map((r) => (
          <article
            key={r.id}
            className={
              "border-b p-3.5 md:px-gutter-md md:py-3 flex flex-wrap items-center justify-between gap-3 " +
              border
            }
          >
            <div className="min-w-0 break-words">
              <h3 className="font-medium text-body-md">{r.name}</h3>
              <p className="font-mono text-mono-sm break-all">{r.id}</p>
            </div>
            <div className="flex items-center flex-wrap gap-2.5">
              <span>
                <SpatialBadge tone={r.state !== "registered" ? "neutral" : r.checkedAt ? "secondary" : "primary"}>
                  {r.state !== "registered"
                    ? "Inscrição retirada"
                    : r.checkedAt
                      ? "Presente · " + date(r.checkedAt)
                      : "Inscrito (Aguardando)"}
                </SpatialBadge>
              </span>
              {r.state === "registered" && !r.checkedAt && (
                <SpatialButton variant="primary"
                  disabled={!event.active}
                  className={primary}
                  onClick={() => {
                    setSelected(r);
                    setReceipt(null);
                    setError("");
                  }}
                >
                  Confirmar entrada
                </SpatialButton>
              )}
            </div>
          </article>
        ))}
        <div className="p-3">{page.pages}</div>
      </SpatialPanel>
      {selected && (
        <SpatialDialog
          open
          title={receipt ? "Entrada confirmada" : "Confirmar entrada nominal"}
          description={event.title}
          busy={busy}
          onClose={() => {
            if (!busy) setSelected(null);
          }}
          footer={receipt ? (
            <SpatialButton variant="primary" onClick={() => setSelected(null)}>
              Fechar
            </SpatialButton>
          ) : (
            <>
              <SpatialButton variant="outline" disabled={busy} onClick={() => setSelected(null)}>
                Cancelar
              </SpatialButton>
              <SpatialButton
                variant="primary"
                loading={busy}
                loadingText="Confirmando…"
                disabled={
                  !event.active ||
                  !rows.some(
                    (r) => r.id === selected.id && r.state === "registered" && !r.checkedAt,
                  )
                }
                onClick={() => void checkIn(selected)}
              >
                Confirmar entrada
              </SpatialButton>
            </>
          )}
        >
          <SpatialPanel padding="md" className="grid gap-1 bg-light-surface-variant/60 dark:bg-dark-surface-variant/60">
            <span className="text-label-sm uppercase">Participante</span>
            <strong className="font-headline text-title-md">{selected.name}</strong>
            <code className="font-mono break-all">{selected.id}</code>
          </SpatialPanel>
          {error && <SpatialAlert tone="error" title="Entrada não confirmada">{error}</SpatialAlert>}
          {receipt && (
            <SpatialAlert tone="success" title="Recibo de check-in emitido">
              <dl className="grid gap-1 text-body-sm">
                <div className="flex justify-between gap-3"><dt>Participante</dt><dd className="text-right">{selected.name}</dd></div>
                <div className="flex justify-between gap-3"><dt>Horário</dt><dd className="font-mono">{date(receipt.checkedAt)}</dd></div>
                <div className="flex justify-between gap-3"><dt>Operação</dt><dd className="font-mono break-all text-right">{receipt.operationId}</dd></div>
              </dl>
            </SpatialAlert>
          )}
        </SpatialDialog>
      )}
    </>
  );
}

function PhotoContent({
  eventId,
  photo,
  zoom = false,
}: {
  eventId: string;
  photo: EventPhoto;
  zoom?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const link = useQuery({
    queryKey: ["private-event-photo", eventId, photo.id, zoom],
    queryFn: () => photoLink(eventId, photo.id),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 55000,
  });
  if (link.isError || failed)
    return (
      <span className="flex h-full items-center justify-center text-body-sm">
        Foto indisponível ·{" "}
        {zoom ? (
          <SpatialButton variant="secondary"
            type="button"
            className={secondary}
            onClick={async () => {
              await link.refetch();
              setFailed(false);
            }}
          >
            Tentar novamente
          </SpatialButton>
        ) : (
          "Ampliar para tentar novamente"
        )}
      </span>
    );
  if (!link.data)
    return (
      <span role="status" className="p-3">
        Carregando foto…
      </span>
    );
  return (
    <img
      src={link.data.url}
      alt={"Foto do evento em " + date(photo.createdAt)}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={
        zoom
          ? "w-full max-h-[55dvh] object-contain"
          : "w-full h-full object-cover motion-safe:group-hover:scale-[1.02] transition-transform duration-200"
      }
    />
  );
}

function SendPhotos({
  event,
  close,
  saved,
}: {
  event: EventDetails;
  close: () => void;
  saved: () => void;
}) {
  const page = usePage<Registration>("listRegistrations", event.id);
  const [search, setSearch] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [selected, setSelected] = useState<Registration[]>([]);
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(0);
  const tasks = useRef<ReturnType<typeof prepareUpload>[]>([]);
  const lock = useRef(false);
  const frozen = busy || tasks.current.length > 0;
  const filtered = page.items.filter(
    (r) => r.state === "registered" && matches(r, search),
  );
  async function send() {
    if (lock.current || !declared || !files.length) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!tasks.current.length)
        tasks.current = files.map((file) =>
          prepareUpload(
            file,
            selected.map((r) => r.id),
          ),
        );
      while (tasks.current.length) {
        await tasks.current[0](event.id);
        tasks.current.shift();
        setSent((n) => n + 1);
        saved();
      }
      close();
    } catch {
      setError(
        "Envio não confirmado. Verifique o formato, o tamanho e o consentimento dos inscritos. Tente novamente para continuar do último arquivo confirmado.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <ConsultationDialog
      title="Enviar fotos"
      subtitle={event.title}
      close={() => {
        if (!busy) close();
      }}
    >
      <fieldset disabled={frozen} className="grid min-w-0 gap-3">
        <label className="p-4 rounded-lg border-2 border-dashed border-light-primary/40 dark:border-dark-primary/40 bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 flex flex-col items-center text-center gap-1.5 cursor-pointer focus-within:outline-2">
          <Upload size={28} />
          <strong>Selecionar arquivos JPEG ou PNG</strong>
          <span>Até 2 MiB por arquivo</span>
          <input
            type="file"
            multiple
            className="sr-only"
            accept="image/jpeg,image/png"
            onChange={(e) => {
              setFiles(Array.from(e.target.files ?? []));
              setDeclared(false);
              setError("");
            }}
          />
          {files.length > 0 && (
            <span>{files.map((f) => f.name).join(", ")}</span>
          )}
        </label>
        <div className="flex flex-wrap justify-between gap-2">
          <strong>Seleção manual de inscritos por nome</strong>
          <span className={badge}>{selected.length} / 20</span>
        </div>
        <SearchPage value={search} change={setSearch} />
        {page.status ||
          (!filtered.length && (
            <p>Nenhum inscrito ativo encontrado nesta página.</p>
          ))}
        <div className="max-h-48 overflow-auto">
          {filtered.map((r) => {
            const checked = selected.some((s) => s.id === r.id);
            return (
              <label
                key={r.id}
                className={"flex items-center gap-2 border-b py-2 " + border}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && selected.length >= 20}
                  onChange={() => {
                    setSelected(
                      checked
                        ? selected.filter((s) => s.id !== r.id)
                        : [...selected, r],
                    );
                    setDeclared(false);
                  }}
                />
                <span>
                  {r.name}
                  <small className="block font-mono break-all">{r.id}</small>
                </span>
              </label>
            );
          })}
        </div>
        {page.pages}
        {selected.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {selected.map((r) => (
              <SpatialButton variant="outline"
                key={r.id}
                className={badge}
                onClick={() => {
                  setSelected(selected.filter((s) => s.id !== r.id));
                  setDeclared(false);
                }}
              >
                {r.name} · {r.id.slice(-6)} ×
              </SpatialButton>
            ))}
          </div>
        )}
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={declared}
            onChange={(e) => setDeclared(e.target.checked)}
          />
          {selected.length
            ? "Confirmo que apenas os inscritos selecionados são identificáveis em cada foto."
            : "Confirmo que não há pessoas identificáveis nas fotos."}
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <p role="status">
        {sent} de {files.length} fotos confirmadas
      </p>
      <SpatialButton variant="primary"
        className={primary}
        disabled={busy || !event.active || !files.length || !declared}
        onClick={() => void send()}
      >
        {busy
          ? "Enviando…"
          : tasks.current.length
            ? "Tentar novamente"
            : "Enviar fotos"}
      </SpatialButton>
    </ConsultationDialog>
  );
}

function Gallery({
  event,
  back,
  write,
}: {
  event: EventDetails;
  back: string;
  write: boolean;
}) {
  const page = usePage<EventPhoto>("listPhotos", event.id);
  const [zoom, setZoom] = useState<EventPhoto | null>(null);
  const [upload, setUpload] = useState(false);
  const client = useQueryClient();
  const [notice, setNotice] = useState("");
  return (
    <div className="flex min-w-0 flex-col gap-gutter-md">
      <section
        className={
          card + " p-gutter-md flex flex-wrap items-start justify-between gap-3"
        }
      >
        <div className="flex min-w-0 flex-col gap-1">
          {!page.status && (
            <span className={badge + " self-start"}>
              {page.items.length} fotos nesta página
            </span>
          )}
          <h1 className={heading}>Acervo de Fotos — {event.title}</h1>
          <p className={muted}>
            {event.location} • {date(event.startsAt)} • Marcação manual de
            inscritos confirmados.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link className={secondary} href={back}>
            Ver detalhe do evento <ArrowRight size={16} />
          </Link>
          {write && (
            <SpatialButton variant="primary"
              disabled={!event.active}
              className={primary}
              onClick={() => {
                setUpload(true);
                setNotice("");
              }}
            >
              <Upload size={16} />
              Enviar fotos
            </SpatialButton>
          )}
        </div>
      </section>
      {notice && <p role="status">{notice}</p>}
      {page.status}
      <section
        aria-label="Miniaturas de fotos do evento"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md"
      >
        {page.items.map((photo) => (
          <article
            key={photo.id}
            className={card + " p-3.5 flex min-w-0 flex-col gap-3"}
          >
            <SpatialButton variant="outline"
              type="button"
              aria-label={"Ampliar foto " + photo.id.slice(0, 8)}
              onClick={() => setZoom(photo)}
              className={
                "group relative h-44 rounded overflow-hidden bg-light-surface-variant dark:bg-dark-surface-variant border text-left " +
                border
              }
            >
              <PhotoContent eventId={event.id} photo={photo} />
              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded bg-light-surface/90 dark:bg-dark-surface/90 text-label-sm shadow-soft-btn">
                <ZoomIn size={14} />
                Ampliar
              </span>
            </SpatialButton>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-title-md truncate">
                Foto {photo.id.slice(0, 8)}
              </h2>
              {photo.subjectCount != null && (
                <span className={badge + " shrink-0"}>
                  {photo.subjectCount} marcados
                </span>
              )}
            </div>
            <div
              className={
                "flex flex-wrap items-center justify-between text-label-sm pt-2 border-t " +
                border
              }
            >
              <span className="font-mono tabular-nums">
                {date(photo.createdAt)}
              </span>
              <SpatialButton variant="ghost"
                className="text-light-primary dark:text-dark-primary font-semibold hover:underline"
                onClick={() => setZoom(photo)}
              >
                Ampliar
              </SpatialButton>
            </div>
          </article>
        ))}
      </section>
      {page.pages}
      {zoom && (
        <ConsultationDialog
          title={"Foto " + zoom.id.slice(0, 8)}
          subtitle={date(zoom.createdAt)}
          close={() => setZoom(null)}
        >
          <PhotoContent eventId={event.id} photo={zoom} zoom />
        </ConsultationDialog>
      )}
      {upload && write && (
        <SendPhotos
          event={event}
          close={() => setUpload(false)}
          saved={() => {
            setNotice(
              "Foto recebida. Consulte as páginas do acervo para localizá-la.",
            );
            page.reset();
            void client.invalidateQueries({
              queryKey: ["event-operations", event.id, "listPhotos"],
            });
          }}
        />
      )}
    </div>
  );
}
