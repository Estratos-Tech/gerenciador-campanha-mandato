"use client";
import { SpatialButton } from "@/design-system";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Phone } from "lucide-react";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
import {
  leaderEntriesQuery,
  leaderPhotosQuery,
  readLeaderContacts,
  readLeaderPhoto,
  type ProfileEntry,
} from "@/lib/backend/leader-profile";
import { profileMuted } from "./LeaderProfileEditor";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

function useRecords(
  leaderId: string,
  tab: "visits" | "events" | "proposals",
  enabled: boolean,
) {
  const client = useQueryClient();
  const result = useQuery({
    queryKey: ["leader-profile", leaderId, "entries", "summary", tab],
    enabled,
    staleTime: 15_000,
    refetchInterval: tab === "proposals" ? 60_000 : false,
    queryFn: async ({ signal }) => {
      const records = new Map<string, ProfileEntry>();
      const seen = new Set<string>();
      let cursor: string | null = null;
      do {
        signal.throwIfAborted();
        const page = await client.fetchQuery(
          leaderEntriesQuery(leaderId, tab, cursor, true),
        );
        for (const item of page.items) records.set(item.id, item);
        if (
          page.next &&
          (seen.has(page.next) || page.next !== page.items.at(-1)?.id)
        )
          throw Error("Página inválida.");
        cursor = page.next;
        if (cursor) seen.add(cursor);
      } while (cursor);
      return [...records.values()];
    },
  });
  return enabled && result.isSuccess ? result.data : undefined;
}

export const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
function total(
  items: ProfileEntry[] | undefined,
  field: "registered" | "paid",
) {
  if (!items) return "—";
  const amounts = items
    .map((item) => item.amounts?.[field])
    .filter((value): value is number => value != null);
  if (!amounts.length && items.length) return "Não informado";
  const cents = amounts.reduce(
    (sum, value) => sum + Math.round(value * 100),
    0,
  );
  return (
    brl.format(cents / 100) +
    (amounts.length < items.length ? " (parcial)" : "")
  );
}

export function useRelationship(
  leaderId: string,
  enabled: boolean,
  amendments: boolean,
  events: boolean,
) {
  const proposals = useRecords(leaderId, "proposals", enabled && amendments);
  const visits = useRecords(leaderId, "visits", enabled);
  const links = useRecords(leaderId, "events", enabled && events);
  const photos = useQuery({ ...leaderPhotosQuery(leaderId, null), enabled });
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const dates = visits?.flatMap(({ fields }) =>
    fields?.status === "recorded" && fields.date && fields.date <= today
      ? [fields.date]
      : [],
  );
  const last = dates?.sort().at(-1);
  const registered = total(proposals, "registered");
  return {
    metrics: [
      ["Propostas Orçamentárias", registered],
      [
        "Fotos Junto",
        photos.isSuccess
          ? photos.data.total +
            (photos.data.total === 1 ? " registro" : " registros")
          : "—",
      ],
      [
        "Eventos Juntos",
        links
          ? links.length + (links.length === 1 ? " vínculo" : " vínculos")
          : "—",
      ],
      [
        "Compromissos",
        visits
          ? String(
              visits.filter(
                ({ fields }) =>
                  fields?.status === "planned" &&
                  fields.date &&
                  fields.date >= today,
              ).length,
            ) + " em aberto"
          : "—",
      ],
    ],
    counts: {
      proposals: proposals?.length,
      photos: photos.isSuccess ? photos.data.total : undefined,
      events: links?.length,
      notes: undefined,
    },
    count: proposals?.length,
    summary: [
      ["Total em propostas", registered],
      ["Valor já pago", total(proposals, "paid")],
      [
        "Última visita presencial",
        last
          ? last.split("-").reverse().join("/")
          : visits
            ? "Sem registro"
            : "—",
      ],
    ],
  };
}

export function LeaderContacts({ leaderId }: { leaderId: string }) {
  const result = useQuery({
    queryKey: ["leader-profile", leaderId, "contacts"],
    queryFn: () => readLeaderContacts(leaderId),
    gcTime: 0,
  });
  if (result.isError)
    return (
      <SpatialButton variant="ghost"
        type="button"
        className="text-label-sm underline"
        onClick={() => void result.refetch()}
      >
        Tentar consultar contatos novamente
      </SpatialButton>
    );
  if (!result.data)
    return <p className="text-label-sm">Consultando contatos…</p>;
  return (
    <div
      className={
        profileMuted +
        " flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-label-sm max-sm:-ml-[60px] max-sm:mt-2 max-sm:flex-col max-sm:items-start max-sm:border-t max-sm:border-light-outline-variant/60 dark:max-sm:border-dark-outline-variant/60"
      }
      aria-label="Contatos declarados"
    >
      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
        <Phone
          size={15}
          className="text-light-primary dark:text-dark-primary"
        />
        <span className="sr-only">Telefone · </span>
        {result.data.phone ?? "Telefone não informado"}
      </span>
      <span className="inline-flex min-w-0 items-center gap-1 break-all">
        <Mail
          size={15}
          className="shrink-0 text-light-primary dark:text-dark-primary"
        />
        <span className="sr-only">E-mail · </span>
        {result.data.email ?? "E-mail não informado"}
      </span>
    </div>
  );
}

export async function preparePhoto(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Selecione um JPEG, PNG ou WebP de até 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw Error("Não foi possível converter a foto.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const photo = canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
    if (!photo || photo.length > 2_796_200)
      throw Error("Envie uma foto de menor resolução.");
    return photo;
  } finally {
    bitmap.close();
  }
}

export function LeaderPhoto({
  leaderId,
  noteId,
}: {
  leaderId: string;
  noteId: string;
}) {
  const photo = useQuery({
    queryKey: ["leader-profile", leaderId, "photo", noteId],
    queryFn: () => readLeaderPhoto(leaderId, noteId),
    gcTime: 0,
    staleTime: 60_000,
  });
  if (photo.isError)
    return (
      <SpatialButton variant="ghost"
        type="button"
        className="text-label-sm underline"
        onClick={() => void photo.refetch()}
      >
        Tentar carregar foto novamente
      </SpatialButton>
    );
  return photo.data ? (
    <img
      src={photo.data}
      alt="Foto anexada à anotação"
      className="max-h-96 w-full rounded object-contain"
    />
  ) : (
    <LoadingIndicator compact>Carregando foto…</LoadingIndicator>
  );
}

export function LeaderGallery({ leaderId }: { leaderId: string }) {
  const [pages, setPages] = useState<(string | null)[]>([null]);
  const photos = useQuery(leaderPhotosQuery(leaderId, pages.at(-1) ?? null));
  if (photos.isError)
    return (
      <SpatialButton variant="outline" onClick={() => void photos.refetch()}>
        Tentar consultar fotos novamente
      </SpatialButton>
    );
  if (!photos.data) return <LoadingIndicator compact>Carregando fotos…</LoadingIndicator>;
  const { items, next } = photos.data;
  return (
    <>
      {!items.length && <p>Nenhuma foto anexada.</p>}
      <div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
        {items.map((photo) => (
          <figure
            key={photo.id}
            className="atomic-border grid content-start gap-2 rounded-lg bg-light-surface p-3 shadow-soft-premium dark:bg-dark-surface"
          >
            <LeaderPhoto leaderId={leaderId} noteId={photo.id} />
            <figcaption className={profileMuted + " text-label-sm"}>
              {new Date(photo.createdAt).toLocaleDateString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}
            </figcaption>
          </figure>
        ))}
      </div>
      <SpatialPagination
        className="atomic-border rounded-lg bg-light-surface px-gutter-md py-3 shadow-soft-premium dark:bg-dark-surface"
        label="Páginas de fotos"
        page={pages.length}
        nextDisabled={!next}
        onPageChange={(page) =>
          setPages(page < pages.length ? pages.slice(0, -1) : [...pages, next])
        }
      />
    </>
  );
}
