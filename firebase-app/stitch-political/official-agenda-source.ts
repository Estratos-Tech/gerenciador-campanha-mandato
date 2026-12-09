import { Timestamp } from "firebase/firestore";
import type { AgendaDependencies } from "../../app/agenda-view";
import type { CampaignEvent } from "../../lib/campaign-types";
import type { MandatePublicQuery } from "../../lib/mandate-public-client";

type Scope = {
  tenantId: string;
  getPermissions: () => readonly string[];
};

const officialSources = {
  camara: { name: "Câmara dos Deputados", url: "https://www.camara.leg.br/agenda" },
  senado: { name: "Senado Federal", url: "https://www25.senado.leg.br/web/atividade/agenda" },
  stf: { name: "Supremo Tribunal Federal", url: "https://portal.stf.jus.br/" },
};
const exampleRoster: ReturnType<AgendaDependencies["roster"]> = [
  { id: "synthetic-leader", name: "Liderança de exemplo", phone: "", personType: "leader" },
  {
    id: "synthetic-supporter",
    name: "Apoio de exemplo",
    phone: "",
    personType: "supporter",
    leaderId: "synthetic-leader",
  },
];

function civilDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T12:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function createOfficialAgendaFixture({ tenantId, getPermissions }: Scope) {
  const day = new Date();
  day.setHours(14, 0, 0, 0);
  let events: CampaignEvent[] = [
    {
      id: "synthetic-cabinet-meeting",
      title: "Reunião de equipe",
      startsAt: Timestamp.fromDate(day),
      address: "Gabinete de exemplo",
      status: "scheduled",
      calendarType: "ulissis",
    },
  ];
  const listeners = new Set<() => void>();
  const closedSnapshot: CampaignEvent[] = [];
  const canRead = () => !!tenantId && getPermissions().includes("politica.eventos.read");
  function requireGrant(write = false) {
    const permissions = getPermissions();
    if (!canRead() || (write && !permissions.includes("politica.eventos.write"))) {
      throw Error("Seu acesso não permite esta operação.");
    }
  }
  const publish = (next: CampaignEvent[]) => {
    events = next;
    for (const listener of listeners) listener();
  };
  const dependencies: AgendaDependencies = {
    async create(fields) {
      requireGrant(true);
      if (fields.tenantId !== tenantId) throw Error("Gabinete indisponível.");
      publish([...events, { ...fields, id: crypto.randomUUID() } as unknown as CampaignEvent]);
    },
    async update(id, fields) {
      requireGrant(true);
      if ("tenantId" in fields || "id" in fields || !events.some((event) => event.id === id))
        throw Error("Compromisso indisponível.");
      publish(events.map((event) => (event.id === id ? { ...event, ...fields } : event)));
    },
    roster() {
      requireGrant(true);
      return exampleRoster.map((person) => ({ ...person }));
    },
    async suggest(id, quantity, filter) {
      requireGrant(true);
      const event = events.find((item) => item.id === id);
      if (!event) throw Error("Compromisso indisponível.");
      const volunteers = exampleRoster
        .map((person, i) => ({
          ...person,
          distanceKm: i + 1,
          profile: "Apoio de exemplo",
          collaborationType: i === 0 ? ("volunteer" as const) : ("paid" as const),
        }))
        .filter((person) => filter === "all" || filter === person.collaborationType)
        .slice(0, quantity);
      return {
        event: { id, title: event.title, address: event.address },
        requestedQuantity: quantity,
        foundQuantity: volunteers.length,
        volunteerCount: volunteers.length,
        communities: volunteers.length
          ? [
              {
                id: "synthetic-community",
                name: "Comunidade de exemplo",
                type: "chapel",
                address: "Endereço de exemplo",
                region: "Região de exemplo",
                latitude: -15.79,
                longitude: -47.89,
                distanceKm: 1,
                volunteerCount: volunteers.length,
                volunteers,
              },
            ]
          : [],
      };
    },
  };
  const publicQuery: MandatePublicQuery = async (input) => {
    requireGrant();
    const sourceKey = input.source;
    const source =
      typeof sourceKey === "string" && Object.hasOwn(officialSources, sourceKey)
        ? officialSources[sourceKey as keyof typeof officialSources]
        : undefined;
    const checkedAt = new Date().toISOString();
    if (input.action === "agenda" && source && civilDay(input.date)) {
      const weekend = [0, 6].includes(new Date(input.date + "T12:00:00Z").getUTCDay());
      const span = input.days === 7 ? 7 : 1;
      const first = new Date(input.date + "T12:00:00Z");
      if (weekend && span > 1)
        first.setUTCDate(first.getUTCDate() + (first.getUTCDay() === 6 ? 2 : 1));
      const date = first.toISOString().slice(0, 10);
      const rows =
        weekend && span === 1
          ? []
          : [
              {
                id: `synthetic-${input.source}-${date}`,
                start: date + "T14:00:00",
                title: "Sessão de exemplo",
                source: source.name,
                place: "Plenário de exemplo",
                status: "Programada",
                url: source.url,
              },
            ];
      return {
        data: { rows, scope: "Dados sintéticos · Agenda oficial", warnings: [], checkedAt },
      };
    }
    if (
      (input.action === "votes" || input.action === "laws") &&
      civilDay(input.start) &&
      civilDay(input.end) &&
      input.start <= input.end &&
      (input.action === "laws" || (source && input.source !== "stf"))
    ) {
      const page = Number(input.page ?? 1);
      const votes = input.action === "votes";
      const rows = [
        {
          id: `synthetic-${input.action}-${page}`,
          start: input.end + "T14:00:00",
          source: votes && source ? source.name : "Legislação federal",
          title: votes ? `Votação de exemplo ${page}` : "Lei ordinária de exemplo",
          summary: "Registro sintético para conferir a interface.",
          status: votes ? "Concluída" : "Publicada",
          url: votes && source ? source.url : "https://www.planalto.gov.br/",
        },
      ];
      return {
        data: {
          rows,
          scope: "Dados sintéticos · Atividade legislativa",
          warnings: [],
          checkedAt,
          nextPage: votes && page === 1 ? 2 : null,
        },
      };
    }
    throw Error("Confira as datas e a fonte da consulta.");
  };
  return {
    dependencies,
    publicQuery,
    getSnapshot: () => (canRead() ? events : closedSnapshot),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
