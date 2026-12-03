"use client";
import { useEffect, useState } from "react";
import {
  queryMandatePublic,
  type MandatePublicQuery,
} from "@/lib/mandate-public-client";
import { MandateLegislativeActivity } from "./mandate-content";
import { AgendaView } from "./agenda-view";
import type { CampaignEvent } from "@/lib/campaign-types";
import { officialEventHeading, officialEventText } from "@/lib/mandate-agenda-display.mjs";

const calendarDateFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function MandateAgenda({
  events,
  canCreate,
  tenantId,
  publicQuery = queryMandatePublic,
}: {
  events: CampaignEvent[];
  canCreate: boolean;
  tenantId: string;
  publicQuery?: MandatePublicQuery;
}) {
  const [source, setSource] = useState("politico"),
    [date, setDate] = useState(
      () =>
        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`,
    ),
    [rows, setRows] = useState<any[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [scope, setScope] = useState(""),
    [warnings, setWarnings] = useState<string[]>([]);
  const [rangeDays, setDays] = useState(7);
  useEffect(() => {
    if (source === "politico") return;
    let current = true;
    setLoading(true);
    setRows([]);
    setError("");
    setScope("");
    setWarnings([]);
    publicQuery({ action: "agenda", source, date, days: rangeDays })
      .then((r: any) => {
        if (current) {
          setRows(r.data.rows);
          setScope(r.data.scope);
          setWarnings(r.data.warnings || []);
        }
      })
      .catch((e) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [source, date, rangeDays, publicQuery]);
  const monthDate = new Date(date + "T12:00:00");
  const days = new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() + 1,
    0,
  ).getDate();
  const monthPrefix = date.slice(0, 7);
  const monthLabel = monthDate.toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
  function moveMonth(delta: number) {
    const d = new Date(
      monthDate.getFullYear(),
      monthDate.getMonth() + delta,
      1,
      12,
    );
    setDate(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`,
    );
  }
  return (
    <section className="space-y-6">
      <div>
        <p className="eyebrow">Tempo para o que importa</p>
        <h1 className="mt-2">Agenda</h1>
        <p className="mt-3 text-muted-foreground">
          Seu gabinete e a atividade legislativa, em um só lugar.
        </p>
      </div>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Fonte da agenda"
      >
        {[
          ["politico", "Agenda do político"],
          ["camara", "Câmara dos Deputados"],
          ["senado", "Senado Federal"],
          ["stf", "Supremo Tribunal Federal"],
        ].map(([id, label]) => (
          <button
            className={`mandate-action rounded-xl border px-5 py-3 font-bold ${source === id ? "bg-primary text-primary-foreground" : "bg-card"}`}
            key={id}
            aria-pressed={source === id}
            onClick={() => setSource(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <article className="mandate-surface rounded-2xl border bg-card p-5">
        <div className="mb-4 flex items-center justify-between">
          <button
            aria-label="Mês anterior"
            onClick={() => moveMonth(-1)}
            className="mandate-action rounded-xl border px-4 py-2"
          >
            ←
          </button>
          <h2 className="text-xl font-black">
            {monthLabel.charAt(0).toLocaleUpperCase("pt-BR") + monthLabel.slice(1)}
          </h2>
          <button
            aria-label="Próximo mês"
            onClick={() => moveMonth(1)}
            className="mandate-action rounded-xl border px-4 py-2"
          >
            →
          </button>
        </div>
        <div className="mandate-agenda-calendar grid grid-cols-7 gap-2">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
            <span
              key={d}
              className="text-center text-xs font-bold text-muted-foreground"
            >
              {d}
            </span>
          ))}
          {Array.from(
            {
              length: new Date(
                monthDate.getFullYear(),
                monthDate.getMonth(),
                1,
              ).getDay(),
            },
            (_, i) => (
              <span key={`empty-${i}`} />
            ),
          )}
          {Array.from({ length: days }, (_, i) => {
            const day = `${monthPrefix}-${String(i + 1).padStart(2, "0")}`;
            const dayLabel = calendarDateFormat.format(new Date(monthDate.getFullYear(), monthDate.getMonth(), i + 1, 12));
            const count = source === "politico"
              ? events.filter((e) => {
                  const d = e.startsAt.toDate();
                  return (
                    d.getFullYear() === monthDate.getFullYear() &&
                    d.getMonth() === monthDate.getMonth() &&
                    d.getDate() === i + 1
                  );
                }).length
              : rows.filter((row) => String(row.start || "").slice(0, 10) === day).length;
            return (
              <button
                key={day}
                aria-label={`${dayLabel}, ${count} ${source === "politico" ? (count === 1 ? "compromisso" : "compromissos") : (count === 1 ? "item oficial" : "itens oficiais")}`}
                aria-pressed={date === day}
                onClick={() => setDate(day)}
                className={`mandate-action relative min-h-12 min-w-0 rounded-xl border p-2 font-bold ${date === day ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {i + 1}
                {count > 0 && (
                  <span className="mandate-agenda-day-count ml-2 rounded-full bg-muted px-1 text-xs text-foreground">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </article>
      {source === "politico" ? (
        <AgendaView
          selectedDate={date}
          mandate
          events={events.filter((e) => {
            const start = e.startsAt.toDate();
            const end = e.endsAt?.toDate() || start;
            const dayStart = new Date(date + "T00:00:00"),
              dayEnd = new Date(date + "T23:59:59");
            return start <= dayEnd && end >= dayStart;
          })}
          canCreate={canCreate}
          tenantId={tenantId}
        />
      ) : (
        <>
          <label className="flex items-center gap-3 font-bold">
            Período
            <select
              className="mandate-control rounded-xl border p-3"
              value={rangeDays}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={1}>Somente o dia</option>
              <option value={7}>Próximos 7 dias</option>
            </select>
          </label>
          <label className="flex items-center gap-3 font-bold">
            Data
            <input
              type="date"
              className="mandate-control rounded-xl border p-3"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
            />
          </label>
          <p className="text-sm text-muted-foreground">
            {scope ? `${scope} · ` : ""}Horário de Brasília. Eventos públicos não são compromissos
            confirmados do seu parlamentar.
          </p>
          {!loading && !error && (
            <p className="mandate-surface rounded-2xl border bg-card p-4 font-semibold">
              {rows.length} item(ns) oficial(is) retornado(s) para o período selecionado.
            </p>
          )}
          {warnings.map((w) => (
            <p key={w} role="status" className="mandate-source-warning border p-3">
              {w}
            </p>
          ))}
          {loading ? (
            <p role="status">Consultando a agenda oficial…</p>
          ) : error ? (
            <p
              role="alert"
              className="rounded-xl border border-destructive p-4 text-destructive"
            >
              {error}
            </p>
          ) : !rows.length ? (
            <article className="mandate-surface rounded-2xl border bg-card p-8">
              Nenhum evento retornado pela fonte para o período selecionado.
              Experimente outra data; isso não comprova ausência de atividade
              legislativa.
            </article>
          ) : (
            <div className="grid gap-4">
              {rows.map((r) => {
                const fullTitle = officialEventText(r.title);
                const heading = officialEventHeading(fullTitle);
                return (
                <article
                  key={r.id}
                  className="mandate-agenda-public-event mandate-surface flex gap-6 rounded-2xl border bg-card p-6"
                >
                  <div className="text-3xl font-black text-primary">
                    <span className="block text-sm">
                      {r.start?.slice(0, 10)}
                    </span>
                    {r.start?.slice(11, 16) || "—"}
                  </div>
                  <div>
                    <p className="eyebrow">
                      {r.source} · {r.status}
                    </p>
                    <h2 className="my-2 text-xl font-bold">{heading}</h2>
                    <p className="text-sm text-muted-foreground">{r.place}</p>
                    {r.relator && <p className="mt-2 text-sm"><strong>Relator:</strong> {r.relator}</p>}
                    {r.detail && <p className="mt-2 text-sm text-muted-foreground">{r.detail}</p>}
                    {fullTitle && fullTitle !== heading && (
                      <details className="mt-3">
                        <summary className="mandate-action inline-block cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold">Ver texto completo retornado pela fonte</summary>
                        <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words text-sm text-muted-foreground">{fullTitle}</p>
                      </details>
                    )}
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 inline-block font-bold text-primary underline"
                    >
                      Ver programação oficial ↗
                    </a>
                  </div>
                </article>
                );
              })}
            </div>
          )}
        </>
      )}
      <MandateLegislativeActivity publicQuery={publicQuery} />
    </section>
  );
}
