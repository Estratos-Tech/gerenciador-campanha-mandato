import {stateByIbgeCode} from '../../functions/src/amendment-territory';
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  object,
  uuid,
  integer,
  type ContractSource,
  type Service,
  type Wire,
  type WorkbenchScope,
  type Leader,
} from "../../lib/mandato-workbench";
const timestamp = "2026-12-04T12:00:00.000Z";
export const fixtureId = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const policy = {
  version: "v1",
  participation: "Usar os dados informados para inscrição e organização deste evento.",
  whatsapp: "Receber comunicações do gabinete por WhatsApp.",
  email: "Receber comunicações do gabinete por e-mail.",
  photos: "Autorizar o uso de imagem no acervo interno deste evento.",
};
const allowed: Record<string, string[]> = {
  "legislative.listDrafts": ["status", "afterId", "limit"],
  "legislative.getDraft": ["draftId"],
  "legislative.getDraftVersion": ["draftId", "revision"],
  "legislative.listDraftVersions": ["draftId", "beforeRevision", "limit"],
  "legislative.saveDraft": [
    "draftId",
    "operationId",
    "expectedRevision",
    "title",
    "body",
    "status",
    "researchId",
    "evidenceIds",
  ],
  "legislative.listMonitors": ["afterId", "limit"],
  "legislative.getMonitor": ["monitorId"],
  "legislative.saveMonitor": ["monitorId", "operationId", "expectedRevision", "topic", "enabled"],
  "legislative.runMonitor": ["monitorId", "operationId", "expectedRevision"],
  "legislative.listMonitorEvents": ["monitorId", "afterId", "limit"],
  "political.listLeaders": [
    "afterId",
    "limit",
    "active",
    "officeDeclared",
    "partyDeclared",
    "uf",
    "municipalityCodeDeclared",
  ],
  "political.createLeader": ["operationId", "fields"],
  "political.getLeader": ["leaderId"],
  "political.getLeaderContacts": ["leaderId"],
  "political.saveLeader": ["leaderId", "operationId", "expectedRevision", "fields"],
  "political.addLeaderNote": ["leaderId", "operationId", "expectedRevision", "body"],
  "political.listLeaderNotes": ["leaderId", "afterId", "limit"],
  "political.listReception": ["afterId", "limit"],
  "political.getReceptionLeader": ["leaderId"],
  "political.createAttendance": ["leaderId", "operationId", "kind"],
  "political.listAttendance": ["afterId", "limit"],
  "relations.listVisits": ["leaderId", "afterId", "limit", "status"],
  "relations.listDemands": ["leaderId", "afterId", "limit", "status"],
  "relations.listRelations": ["leaderId", "afterId", "limit", "kind", "active"],
  "relations.saveVisit": ["leaderId", "visitId", "operationId", "expectedRevision", "fields"],
  "relations.saveDemand": ["leaderId", "demandId", "operationId", "expectedRevision", "fields"],
  "relations.linkEvent": ["leaderId", "eventId", "operationId", "expectedRevision"],
  "relations.linkAmendment": ["leaderId", "year", "amendment", "operationId", "expectedRevision"],
  "relations.unlinkRelation": ["leaderId", "relationId", "operationId", "expectedRevision"],
  "relations.listRecordVersions": ["leaderId", "kind", "recordId", "beforeRevision", "limit"],
  "events.listEvents": ["afterId", "limit"],
  "events.getEvent": ["eventId"],
  "events.saveEvent": ["eventId", "operationId", "expectedRevision", "fields"],
  "events.listRegistrations": ["eventId", "afterId", "limit"],
  "events.createInvite": ["eventId", "operationId", "expiresAt"],
  "events.checkIn": ["eventId", "registrationId", "operationId"],
  "events.getPublicEvent": ["token"],
  "events.registerPublic": [
    "token",
    "registrationId",
    "name",
    "phone",
    "email",
    "consents",
    "consentVersion",
    "municipality","topic","organization",
  ],
  "events.withdrawRegistration": ["token"],
  "events.revokeConsent": ["token", "purposes"],
  "media.listPhotos": ["eventId", "afterId", "limit"],
  "media.uploadPhoto": [
    "eventId",
    "operationId",
    "base64",
    "mime",
    "registrationIds",
    "subjectsDeclaration",
  ],
  "media.getPhotoLink": ["eventId", "photoId"],
  "notices.prepareNotice": ["eventId", "operationId", "registrationIds", "channel"],
  "notices.getNotice": ["eventId", "noticeId"],
  "notices.cancelNotice": ["eventId", "noticeId"],
  "briefs.getBrief": ["config"],
  "briefs.createReport": ["config", "operationId"],
  "briefs.getReport": ["reportId"],
  "briefs.exportReport": ["reportId", "format"],
  "exports.createExport": ["reportId", "format", "operationId"],
  "exports.inspectExportOperation": ["operationId"],
  "exports.getExport": ["jobId"],
  "exports.cancelExport": ["jobId"],
  "exports.getExportDownload": ["jobId"],
  "coach.generate": ["operationId", "years", "uf", "municipality", "focus"],
  "coach.inspect": ["operationId"],
};
function fail(code: string): never {
  throw Object.assign(new Error("Synthetic contract error"), { code });
}
function validateLeaderFields(value:unknown):asserts value is Wire {
 if(!object(value)||typeof value.name!=='string'||!value.name.trim()||value.name.length>200||typeof value.active!=='boolean'||Object.keys(value).some(k=>!['name','active','officeDeclared','partyDeclared','uf','municipalityCodeDeclared','municipalityNameDeclared','phone','email'].includes(k)))fail('invalid-argument');
 const f=value;
 if(f.officeDeclared!=null&&!['mayor','vice_mayor','councillor','deputy','community','other'].includes(String(f.officeDeclared))||f.partyDeclared!=null&&(typeof f.partyDeclared!=='string'||!/^[A-Z0-9.-]{1,20}$/.test(f.partyDeclared))||f.uf!=null&&!Object.values(stateByIbgeCode).includes(String(f.uf))||f.municipalityCodeDeclared!=null&&(typeof f.municipalityCodeDeclared!=='string'||!/^\d{7}$/.test(f.municipalityCodeDeclared)||stateByIbgeCode[f.municipalityCodeDeclared.slice(0,2)]!==f.uf)||f.municipalityNameDeclared!=null&&(typeof f.municipalityNameDeclared!=='string'||!f.municipalityNameDeclared.trim()||f.municipalityNameDeclared.length>120)||f.phone!=null&&(typeof f.phone!=='string'||!/^\+?\d{10,15}$/.test(f.phone))||f.email!=null&&(typeof f.email!=='string'||f.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)))fail('invalid-argument');
}
const clone = <T>(x: T): T => structuredClone(x);
const hash = async (x: unknown) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(typeof x === "string" ? x : JSON.stringify(x)),
      ),
    ),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
const base64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const slice = (rows: Wire[], q: Wire, extras: Wire = {}) => {
  const sorted = [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const start = q.afterId === undefined ? 0 : sorted.findIndex((r) => r.id === q.afterId) + 1;
  if (q.afterId && start === 0) fail("invalid-argument");
  const selected = sorted.slice(start, start + Number(q.limit ?? 20));
  return {
    version: 1,
    items: clone(selected),
    nextAfterId: start + selected.length < sorted.length ? String(selected.at(-1)!.id) : null,
    ...extras,
  };
};
export const allWorkbenchGrants = [
  "legislativo.proposicoes.read",
  "legislativo.minutas.write",
  "legislativo.monitores.manage",
  "politica.liderancas.read",
  "politica.liderancas.write",
  "politica.recepcao.read",
  "politica.atendimentos.create",
  "politica.eventos.read",
  "politica.eventos.write",
  "politica.segmentos.read",
  "politica.comunicacao.send",
  "orcamento.emendas.read",
  "orcamento.relatorios.export",
];
export function createContractFixture(
  scope: WorkbenchScope,
  scenario = "",
  seedLeaders: Leader[] = [],
): { source: ContractSource; audit: { service: Service; input: Wire }[] } {
  const drafts = new Map<string, Wire>(),
    draftVersions = new Map<string, Wire[]>(),
    monitors = new Map<string, Wire>(),
    monitorEvents = new Map<string, Wire[]>(),
    leaders = new Map<string, Wire>(),
    contacts = new Map<string, Wire>(),
    notes = new Map<string, Wire[]>(),
    records = new Map<string, Wire[]>(),
    versions = new Map<string, Wire[]>(),
    attendances: Wire[] = [],
    events = new Map<string, Wire>(),
    registrations = new Map<string, Wire[]>(),
    registrationDetails = new Map<string, Wire>(),
    checks = new Set<string>(),
    photos = new Map<string, Wire[]>(),
    notices = new Map<string, Wire>(),
    noticeMetadata = new Map<
      string,
      { eventId: string; registrationIds: string[]; eventRevision: number }
    >(),
    reports = new Map<string, Wire>(),
    jobs = new Map<string, Wire>(),
    receipts = new Map<string, { request: string; result: Wire }>(),
    invites = new Map<string, { id: string; revision: number; expiresAt?:number }>(),
    management = new Map<string, { id: string; registrationId: string }>(),
    audit: { service: Service; input: Wire }[] = [];
  const count = scenario === "empty" ? 0 : 23;
  for (let n = 1; n <= count; n++) {
    const id = fixtureId(n),
      d = {
        version: 1,
        kind: "INTERNAL_DRAFT",
        id,
        revision: 1,
        title: `Minuta interna ${n}: políticas públicas`,
        body: `Texto sintético da minuta ${n}.\n\nCada versão preserva a memória do trabalho interno. <script>não executar</script>`,
        status: n % 3 === 0 ? "review" : "draft",
        researchId: null,
        evidenceIds: [],
        updatedAt: timestamp,
        officialProtocol: null,
        notice:
          "Minuta interna. Não confirma protocolo, publicação ou autoria de proposição oficial.",
      };
    drafts.set(id, d);
    draftVersions.set(id, [clone(d)]);
    monitors.set(id, {
      version: 1,
      id,
      kind: "TOPIC_MONITOR",
      topic: `Saúde pública ${n}`,
      enabled: true,
      revision: 1,
      baseline: {},
      lastRunAt: null,
      lastSources: [],
      notice:
        "Pesquisa por tema; não comprova autoria, relatoria ou acompanhamento exaustivo de proposições.",
    });
    leaders.set(`leader-${n}`, {
      id: `leader-${n}`,
      name: `Liderança de exemplo ${n}`,
      active: true,
      revision: 0,
      officeDeclared: n % 2 ? "community" : "councillor",
      partyDeclared: "EXEMPLO",
      uf: "RO",
      municipalityCodeDeclared: "1100205",
      municipalityNameDeclared: "Porto Velho",
      provenance: "CABINET_DECLARATION",
      updatedAt: null,
    });
    events.set(id, {
      version: 1,
      id,
      title: `Encontro de exemplo ${n}`,
      startsAt: "2026-12-10T13:00:00.000Z",
      endsAt: "2026-12-10T15:00:00.000Z",
      location: "Auditório do gabinete · dados sintéticos",
      consentPolicy: policy,
      active: true,
      publicRegistrationEnabled: true,
      revision: 1,
      registrationCount: 23,
      checkInCount: 0,
      capabilities: { faceSearch: "not_supported", messaging: "not_configured" },
    });
    registrations.set(
      id,
      Array.from({ length: 23 }, (_, i) => ({
        id: fixtureId(100 + i),
        name: `Participante de exemplo ${i + 1}`,
        state: "registered",
        identityStatus: "SELF_DECLARED",
        channelOwnership: "unverified",
      })),
    );
  }
  if(seedLeaders.length){leaders.clear();for(const item of seedLeaders)leaders.set(item.id,clone(item) as unknown as Wire);}
  invites.set("synthetic-invite", { id: fixtureId(1), revision: 1 });
  function grant(service: Service, action: string) {
    if (
      service === "events" &&
      ["getPublicEvent", "registerPublic", "withdrawRegistration", "revokeConsent"].includes(action)
    )
      return;
    const write = [
      "saveDraft",
      "saveMonitor",
      "runMonitor",
      "createLeader",
      "saveLeader",
      "addLeaderNote",
      "getLeaderContacts",
      "createAttendance",
      "saveVisit",
      "saveDemand",
      "linkEvent",
      "linkAmendment",
      "unlinkRelation",
      "saveEvent",
      "createInvite",
      "checkIn",
      "uploadPhoto",
      "prepareNotice",
      "cancelNotice",
      "createReport",
      "getReport",
      "exportReport",
    ].includes(action);
    const required =
      service === "legislative"
        ? action === "saveDraft"
          ? "legislativo.minutas.write"
          : ["saveMonitor", "runMonitor"].includes(action)
            ? "legislativo.monitores.manage"
            : "legislativo.proposicoes.read"
        : service === "political"
          ? action === "createAttendance"
            ? "politica.atendimentos.create"
            : ["listReception", "getReceptionLeader", "listAttendance"].includes(action)
              ? "politica.recepcao.read"
              : write
                ? "politica.liderancas.write"
                : "politica.liderancas.read"
          : service === "relations"
            ? write
              ? "politica.liderancas.write"
              : "politica.liderancas.read"
            : ["events", "media"].includes(service)
              ? write
                ? "politica.eventos.write"
                : "politica.eventos.read"
              : service === "notices"
                ? write
                  ? "politica.comunicacao.send"
                  : "politica.segmentos.read"
                : service === "exports" || write
                  ? "orcamento.relatorios.export"
                  : "orcamento.emendas.read";
    if (!scope.permissions.includes(required)) fail("permission-denied");
    if (service === "notices" && !scope.permissions.includes("politica.segmentos.read"))
      fail("permission-denied");
    if (
      ["briefs", "exports", "coach"].includes(service) &&
      !scope.permissions.includes("orcamento.emendas.read")
    )
      fail("permission-denied");
  }
  const source: ContractSource = {
    async request(service, input) {
      const q = input as Wire,
        key = `${service}.${input.action}`,
        action = input.action;
      const fields = action === "inspectOperation" ? ["operationId"] : allowed[key];
      if (
        !fields ||
        q.version !== 1 ||
        Object.keys(q).some((k) => !["version", "action", ...fields].includes(k))
      )
        fail("invalid-argument");
      grant(service, action);
      audit.push({ service, input: clone(q) });
      await new Promise((r) => setTimeout(r, scenario === "slow" ? 650 : 35));
      grant(service, action);
      if (scenario === "read-error" && !q.operationId) fail("unavailable");
      if (scenario === "denied") fail("permission-denied");
      if (scenario === "policy") fail("failed-precondition");
      if (
        q.limit !== undefined &&
        (!integer(q.limit) || Number(q.limit) < 1 || Number(q.limit) > 20)
      )
        fail("invalid-argument");
      const operationKey = `${service}:${String(q.operationId)}`;
      if (action === "inspectOperation" || action === "inspect") {
        const r = receipts.get(operationKey);
        if (r && ["political", "relations"].includes(service))
          grant(service, JSON.parse(r.request).action);
        return clone(r?.result ?? { version: 1, status: "unknown", operationId: q.operationId });
      }
      if (action === "inspectExportOperation") {
        const r = receipts.get(operationKey);
        if (r && ["political", "relations"].includes(service))
          grant(service, JSON.parse(r.request).action);
        return clone(r?.result ?? { version: 1, state: "unknown", operationId: q.operationId });
      }
      if (q.operationId) {
        if (!uuid(q.operationId)) fail("invalid-argument");
        const old = receipts.get(operationKey);
        if (old) {
          if (old.request !== JSON.stringify(q)) fail("aborted");
          return clone(old.result);
        }
      }
      if (scenario === "conflict" && q.operationId) fail("aborted");
      let result: Wire | undefined;
      if (service === "legislative") {
        if (action === "listDrafts") {
          const rows = [...drafts.values()]
            .filter((d) => !q.status || d.status === q.status)
            .map(({ body: _, ...d }) => d);
          result = slice(rows, q);
        }
        if (["getDraft", "getDraftVersion", "listDraftVersions"].includes(action)) {
          const d = drafts.get(String(q.draftId));
          if (!d) fail("not-found");
          if (action === "getDraft") result = clone(d);
          else if (action === "getDraftVersion")
            result = clone(
              draftVersions.get(String(q.draftId))!.find((v) => v.revision === q.revision) ??
                fail("not-found"),
            );
          else {
            const rows = [...draftVersions.get(String(q.draftId))!]
                .reverse()
                .filter((v) => !q.beforeRevision || Number(v.revision) < Number(q.beforeRevision)),
              items = rows.slice(0, 20);
            result = {
              version: 1,
              items,
              nextBeforeRevision: rows.length > 20 ? items.at(-1)!.revision : null,
            };
          }
        }
        if (action === "saveDraft") {
          if (
            !uuid(q.draftId) ||
            !integer(q.expectedRevision) ||
            typeof q.title !== "string" ||
            !q.title.trim() ||
            q.title.length > 200 ||
            typeof q.body !== "string" ||
            !q.body.trim() ||
            q.body.length > 50000 ||
            !["draft", "review", "ready", "archived"].includes(String(q.status))
          )
            fail("invalid-argument");
          const id = String(q.draftId),
            old = drafts.get(id);
          if ((old?.revision ?? 0) !== q.expectedRevision) fail("aborted");
          if (
            q.researchId &&
            (q.researchId !== "synthetic-research" ||
              !Array.isArray(q.evidenceIds) ||
              q.evidenceIds.some((id) => !["evidence-1", "evidence-2"].includes(String(id))))
          )
            fail("failed-precondition");
          const d = {
            version: 1,
            kind: "INTERNAL_DRAFT",
            id,
            revision: Number(q.expectedRevision) + 1,
            title: q.title.trim(),
            body: q.body.trim(),
            status: q.status,
            researchId: q.researchId ?? null,
            evidenceIds: clone(q.evidenceIds ?? []),
            updatedAt: timestamp,
            officialProtocol: null,
            notice:
              "Minuta interna. Não confirma protocolo, publicação ou autoria de proposição oficial.",
          };
          drafts.set(id, d);
          draftVersions.set(id, [...(draftVersions.get(id) ?? []), clone(d)]);
          result = {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            resourceId: id,
            revision: d.revision,
            kind: "INTERNAL_DRAFT",
          };
        }
        if (action === "listMonitors") result = slice([...monitors.values()], q);
        if (action === "getMonitor") {
          const m = monitors.get(String(q.monitorId)) ?? fail("not-found");
          result = {
            ...clone(m),
            schedule: {
              state: m.enabled ? "scheduled" : "disabled",
              nextRunAt: m.enabled ? "2026-12-04T18:00:00.000Z" : null,
              lastStatus: null,
              jobStatus: null,
            },
          };
        }
        if (action === "saveMonitor" || action === "runMonitor") {
          const id = String(q.monitorId),
            m = monitors.get(id);
          if (!uuid(id) || (m?.revision ?? 0) !== q.expectedRevision) fail("aborted");
          if (action === "saveMonitor") {
            if (
              typeof q.topic !== "string" ||
              q.topic.trim().length < 3 ||
              q.topic.length > 150 ||
              typeof q.enabled !== "boolean"
            )
              fail("invalid-argument");
            monitors.set(id, {
              version: 1,
              id,
              kind: "TOPIC_MONITOR",
              topic: q.topic.trim(),
              enabled: q.enabled,
              revision: Number(q.expectedRevision) + 1,
              baseline: {},
              lastRunAt: null,
              lastSources: [],
              notice: "Pesquisa por tema; não comprova autoria ou relatoria.",
            });
            result = {
              version: 1,
              status: "completed",
              operationId: q.operationId,
              resourceId: id,
              revision: Number(q.expectedRevision) + 1,
              kind: "TOPIC_MONITOR",
            };
          } else {
            if (!m?.enabled) fail("failed-precondition");
            if (Number(m.lastAttemptAt ?? 0) > Date.now() - 60000) fail("resource-exhausted");
            const first = !object(m.baseline) || !m.baseline.camara;
            const coverage = [
              { source: "camara", status: "ok", observed: 2, retained: 2 },
              {
                source: "senado",
                status: scenario === "partial" ? "partial" : "ok",
                observed: 2,
                retained: 2,
              },
            ];
            Object.assign(m, {
              baseline: { camara: true, senado: scenario !== "partial" },
              lastRunAt: timestamp,
              lastSources: coverage,
              lastAttemptAt: Date.now(),
            });
            if (!first)
              monitorEvents.set(id, [
                {
                  id: `0000000000000002-${"a".repeat(64)}`,
                  kind: "changed",
                  source: "camara",
                  record: {
                    id: "camara-10001",
                    title: "Projeto de exemplo",
                    summary: "Alteração sintética",
                    url: "https://www.camara.leg.br/propostas-legislativas/10001",
                  },
                  topic: m.topic,
                  configRevision: m.revision,
                  evidenceRunId: fixtureId(999),
                  createdAt: timestamp,
                  observedAt: timestamp,
                  sequence: 2,
                },
              ]);
            result = {
              version: 1,
              status: scenario === "partial" ? "partial" : "completed",
              operationId: q.operationId,
              resourceId: id,
              revision: m.revision,
              events: first ? 0 : 1,
              coverage,
              checkedAt: timestamp,
              evidenceRunId: fixtureId(999),
            };
          }
        }
        if (action === "listMonitorEvents")
          result = slice(monitorEvents.get(String(q.monitorId)) ?? [], q);
      }
      if (service === "political") {
        if(action==='createLeader'){
          const f=q.fields;validateLeaderFields(f);
          const newId=await hash([scope.tenantId,scope.uid,q.operationId]);grant(service,action);
          const replay=receipts.get(operationKey);if(replay){if(replay.request!==JSON.stringify(q))fail('aborted');return clone(replay.result);}
          leaders.set(newId,{id:newId,name:String(f.name).trim(),active:f.active,revision:1,officeDeclared:f.officeDeclared??null,partyDeclared:f.partyDeclared??null,uf:f.uf??null,municipalityCodeDeclared:f.municipalityCodeDeclared??null,municipalityNameDeclared:f.municipalityNameDeclared??null,provenance:'CABINET_DECLARATION',updatedAt:timestamp});
          contacts.set(newId,{phone:f.phone??null,email:f.email??null});
          result={version:1,status:'completed',operationId:q.operationId,resourceId:newId,recordId:newId,revision:1};
        }
        const id = String(q.leaderId),
          leader = leaders.get(id);
        if (action === "listLeaders")
          result = slice(
            [...leaders.values()].filter((l) =>
              ["active", "officeDeclared", "partyDeclared", "uf", "municipalityCodeDeclared"].every(
                (k) => q[k] === undefined || l[k] === q[k],
              ),
            ),
            q,
            { total: null, scanned: Math.min(leaders.size, 100), filterScope: "SCAN_WINDOW" },
          );
        const reception = (l: Wire) => ({
          id: l.id,
          name: l.name,
          officeDeclared: l.officeDeclared,
          uf: l.uf,
          municipalityNameDeclared: l.municipalityNameDeclared,
          scheduledAt: null,
          attendanceState: null,
        });
        if (action === "listReception")
          result = slice([...leaders.values()].filter((l) => l.active).map(reception), q, {
            total: null,
            scanned: Math.min(leaders.size, 100),
            filterScope: "SCAN_WINDOW",
          });
        if (action === "listAttendance") result = slice(attendances, q);
        if (action === "getReceptionLeader")
          result = { version: 1, ...reception(leader ?? fail("not-found")) };
        if (
          [
            "getLeader",
            "getLeaderContacts",
            "saveLeader",
            "addLeaderNote",
            "listLeaderNotes",
            "createAttendance",
          ].includes(action) &&
          !leader
        )
          fail("not-found");
        if (action === "getLeader")
          result = {
            version: 1,
            ...clone(leader),
            contactsAvailable: scope.permissions.includes("politica.liderancas.write"),
            financialDataAvailable: false,
          };
        if (action === "getLeaderContacts")
          result = {
            version: 1,
            leaderId: id,
            phone: contacts.get(id)?.phone ?? null,
            email: contacts.get(id)?.email ?? null,
            verification: "DECLARED",
          };
        if (action === "listLeaderNotes") result = slice(notes.get(id) ?? [], q);
        if (action === "saveLeader" || action === "addLeaderNote") {
          if (leader!.revision !== q.expectedRevision) fail("aborted");
          const revision = Number(q.expectedRevision) + 1;
          if (action === "saveLeader") {
            validateLeaderFields(q.fields);
            if (
              !object(q.fields) ||
              typeof q.fields.name !== "string" ||
              !q.fields.name.trim() ||
              typeof q.fields.active !== "boolean"
            )
              fail("invalid-argument");
            const { phone, email, ...fields } = q.fields;
            if (phone !== undefined || email !== undefined)
              contacts.set(id, { phone: phone ?? null, email: email ?? null });
            Object.assign(leader!, fields, { revision, updatedAt: timestamp });
          } else {
            if (typeof q.body !== "string" || !q.body.trim() || q.body.length > 5000)
              fail("invalid-argument");
            notes.set(id, [
              ...(notes.get(id) ?? []),
              { id: String(q.operationId), body: q.body.trim(), revision, createdAt: timestamp },
            ]);
            leader!.revision = revision;
          }
          result = {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            resourceId: id,
            recordId: id,
            revision,
          };
        }
        if (action === "createAttendance") {
          if (!leader!.active || !["meeting", "visit", "delivery"].includes(String(q.kind)))
            fail("failed-precondition");
          const recordId = await hash([scope.uid, q.operationId]);
          attendances.push({
            id: recordId,
            leaderId: id,
            name: leader!.name,
            kind: q.kind,
            state: "waiting",
            createdAt: timestamp,
          });
          result = {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            resourceId: recordId,
            recordId,
            revision: 1,
          };
        }
      }
      if (service === "relations") {
        const leader = leaders.get(String(q.leaderId)) ?? fail("not-found"),
          kind = action.includes("Visit")
            ? "visit"
            : action.includes("Demand")
              ? "demand"
              : String(q.kind ?? "relation"),
          key = `${q.leaderId}:${kind}`;
        if (action.startsWith("list") && action !== "listRecordVersions")
          result = slice(records.get(key) ?? [], q, { revision: leader.revision });
        if (action === "listRecordVersions") {
          const all = [...(versions.get(String(q.recordId)) ?? [])]
            .reverse()
            .filter((r) => !q.beforeRevision || Number(r.revision) < Number(q.beforeRevision));
          result = {
            version: 1,
            items: all.slice(0, 20),
            nextBeforeRevision: all.length > 20 ? all[19].revision : null,
          };
        }
        if (
          ["saveVisit", "saveDemand", "linkEvent", "linkAmendment", "unlinkRelation"].includes(
            action,
          )
        ) {
          if (q.expectedRevision !== leader.revision) fail("aborted");
          const revision = Number(leader.revision) + 1;
          let record: Wire;
          let id: string;
          if (action === "saveVisit" || action === "saveDemand") {
            if (
              !object(q.fields) ||
              typeof q.fields.subject !== "string" ||
              !q.fields.subject.trim() ||
              typeof q.fields.body !== "string" ||
              !q.fields.body.trim()
            )
              fail("invalid-argument");
            id = String(q.visitId ?? q.demandId);
            if (!uuid(id)) fail("invalid-argument");
            record = {
              id,
              revision,
              fields: clone(q.fields),
              createdAt: timestamp,
              updatedAt: timestamp,
              provenance: "CABINET_DECLARATION",
              officialConfirmation: null,
            };
          } else {
            const targetKind = action === "linkEvent" ? "event" : "amendment";
            if (
              !scope.permissions.includes(
                targetKind === "event" ? "politica.eventos.read" : "orcamento.emendas.read",
              )
            )
              fail("permission-denied");
            if (action === "linkEvent" && !events.has(String(q.eventId))) fail("not-found");
            if (
              action === "linkAmendment" &&
              (!scope.years.includes(Number(q.year)) || !q.amendment)
            )
              fail("not-found");
            id =
              action === "unlinkRelation"
                ? String(q.relationId)
                : await hash([targetKind, q.eventId ?? q.amendment, q.year ?? null]);
            record = {
              id,
              kind: targetKind,
              revision,
              active: action !== "unlinkRelation",
              target:
                action === "unlinkRelation"
                  ? null
                  : targetKind === "event"
                    ? { kind: "event", id: q.eventId, title: events.get(String(q.eventId))?.title }
                    : {
                        kind: "amendment",
                        amendment: q.amendment,
                        year: q.year,
                        financialDataIncluded: false,
                      },
              targetState: action === "unlinkRelation" ? "unlinked" : "available",
              provenance: "CABINET_DECLARATION",
              officialConfirmation: null,
            };
          }
          const recordKey = `${q.leaderId}:${action === "linkEvent" ? "event" : action === "linkAmendment" ? "amendment" : action === "unlinkRelation" ? "event" : kind}`,
            rows = records.get(recordKey) ?? [];
          records.set(recordKey, [...rows.filter((r) => r.id !== id), record]);
          versions.set(id, [...(versions.get(id) ?? []), clone(record)]);
          leader.revision = revision;
          result = {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            leaderId: q.leaderId,
            resourceId: id,
            revision,
          };
        }
      }
      if (service === "events") {
        const id = String(q.eventId),
          ev = events.get(id);
        if (action === "listEvents")
          result = slice(
            [...events.values()].map(
              ({ registrationCount: _, checkInCount: __, capabilities: ___, requester: __r, officeResponsible: __o, assessors: __a, amendmentReferences: __m, ...v }) => v,
            ),
            q,
          );
        if (action === "getEvent") result = clone(ev ?? fail("not-found"));
        if (action === "saveEvent") {
          if (
            !uuid(id) ||
            !object(q.fields) ||
            typeof q.fields.title !== "string" ||
            !q.fields.title.trim() ||
            typeof q.fields.startsAt !== "string" ||
            !Number.isFinite(Date.parse(q.fields.startsAt)) ||
            (q.fields.endsAt !== null &&
              Date.parse(String(q.fields.endsAt)) < Date.parse(q.fields.startsAt))
          )
            fail("invalid-argument");
          if(object(q.fields)&&Object.keys(q.fields).some(k=>!['title','startsAt','endsAt','location','active','publicRegistrationEnabled','requester','officeResponsible','assessors','amendmentReferences'].includes(k)))fail('invalid-argument');
          if ((ev?.revision ?? 0) !== q.expectedRevision) fail("aborted");
          const revision = Number(q.expectedRevision) + 1;
          events.set(id, {
            version: 1,
            id,
            ...clone(q.fields),
            consentPolicy: policy,
            revision,
            registrationCount: ev?.registrationCount ?? 0,
            checkInCount: ev?.checkInCount ?? 0,
            capabilities: { faceSearch: "not_supported", messaging: "not_configured" },
          });
          registrations.set(id, registrations.get(id) ?? []);
          result = {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            resourceId: id,
            revision,
          };
        }
        if (action === "listRegistrations")
          result = slice(registrations.get(id) ?? fail("not-found"), q);
        if (action === "createInvite") {
          if (!ev?.active || !ev.publicRegistrationEnabled) fail("failed-precondition");
          const expiresAt=Date.parse(String(q.expiresAt));if(!Number.isFinite(expiresAt)||expiresAt<=Date.now()||expiresAt>Date.now()+7*86400000)fail('invalid-argument');
          const token = `synthetic-${q.operationId}`;
          invites.set(token, { id, revision: Number(ev.revision), expiresAt });
          result = {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            resourceId: await hash(q.operationId),
            expiresAt: q.expiresAt,
            token,
          };
        }
        if (action === "getPublicEvent" || action === "registerPublic") {
          const invite = invites.get(String(q.token)) ?? fail("not-found"),
            event = events.get(invite.id) ?? fail("not-found");
          if(!scope.permissions.includes('politica.eventos.write'))fail('permission-denied');
          if (
            invite.expiresAt!==undefined&&invite.expiresAt<=Date.now() || !event.active ||
            !event.publicRegistrationEnabled ||
            invite.revision !== event.revision
          )
            fail("failed-precondition");
          if (action === "getPublicEvent")
            result = {
              version: 1,
              id: invite.id,
              title: event.title,
              startsAt: event.startsAt,
              endsAt: event.endsAt,
              location: event.location,
              consentPolicy: policy,
            };
          else {
            if (
              !uuid(q.registrationId) ||
              !object(q.consents) ||
              q.consents.participation !== true ||
              !["participation", "whatsapp", "email", "photos"].every(
                (k) => typeof (q.consents as Wire)[k] === "boolean",
              ) ||
              q.consentVersion !== "v1" ||
              typeof q.name !== "string" ||
              !q.name.trim() ||
              (q.consents.whatsapp && !q.phone) ||
              (q.consents.email && !q.email)
            )
              fail("invalid-argument");
            const requestHash=await hash([q.name,q.phone??null,q.email??null,q.consentVersion,q.consents,q.municipality??null,q.topic??null,q.organization??null]);
            const rows = registrations.get(invite.id) ?? [],
              existing = rows.find((r) => r.id === q.registrationId);
            if (existing && registrationDetails.get(`${invite.id}:${q.registrationId}`)?.requestHash!==requestHash) fail("aborted");
            const managementToken = `management-${q.registrationId}`;
            if (!existing) {
              rows.push({
                id: q.registrationId,
                name: q.name,
                state: "registered",
                identityStatus: "SELF_DECLARED",
                channelOwnership: "unverified",
              });
              registrations.set(invite.id, rows);
              registrationDetails.set(`${invite.id}:${q.registrationId}`, {
                requestHash,
                municipality:q.municipality??null,topic:q.topic??null,organization:q.organization??null,
                consents: { version: "v1", ...clone(q.consents) },
                phone: q.phone ?? null,
                email: q.email ?? null,
              });
              event.registrationCount = Number(event.registrationCount) + 1;
            }
            management.set(managementToken, { id: invite.id, registrationId: q.registrationId });
            result = {
              version: 1,
              status: existing?.state ?? "registered",
              registrationId: q.registrationId,
              managementToken,
              channelOwnership: "unverified",
              checkIn: false,
            };
          }
        }
        if (action === "withdrawRegistration" || action === "revokeConsent") {
          const cap = management.get(String(q.token)) ?? fail("not-found"),
            row = registrations.get(cap.id)!.find((r) => r.id === cap.registrationId)!;
          if (action === "withdrawRegistration") row.state = "withdrawn";
          const detail = registrationDetails.get(`${cap.id}:${cap.registrationId}`);
          if (detail && object(detail.consents)) {
            for (const purpose of action === "withdrawRegistration"
              ? ["participation", "whatsapp", "email", "photos"]
              : (q.purposes as string[]))
              detail.consents[purpose] = false;
          }
          result = {
            version: 1,
            status: action === "withdrawRegistration" ? "withdrawn" : "revoked",
            ...(action === "revokeConsent" ? { purposes: q.purposes } : {}),
          };
        }
        if (action === "checkIn") {
          const row = registrations.get(id)?.find((r) => r.id === q.registrationId);
          if (!ev?.active || row?.state !== "registered") fail("failed-precondition");
          const k = `${id}:${q.registrationId}`;
          if (!checks.has(k)) {
            checks.add(k);
            ev.checkInCount = Number(ev.checkInCount) + 1;
          }
          result = {
            version: 1,
            status: "completed",
            operationId: q.operationId,
            resourceId: q.registrationId,
            checkedAt: timestamp,
          };
        }
      }
      if (service === "media") {
        if (!events.has(String(q.eventId))) fail("not-found");
        if (action === "listPhotos")
          result = slice(photos.get(String(q.eventId)) ?? [], q, { faceSearch: "not_supported" });
        if (action === "uploadPhoto") {
          if (
            typeof q.base64 !== "string" ||
            q.base64.length > 2800000 ||
            !["image/png", "image/jpeg"].includes(String(q.mime)) ||
            !Array.isArray(q.registrationIds)
          )
            fail("invalid-argument");
          if (q.subjectsDeclaration === "no_identifiable_people") {
            if (q.registrationIds.length) fail("invalid-argument");
          } else if (q.subjectsDeclaration === "listed_participants_only") {
            if (
              !q.registrationIds.length ||
              q.registrationIds.length > 20 ||
              new Set(q.registrationIds).size !== q.registrationIds.length
            )
              fail("invalid-argument");
            for (const registrationId of q.registrationIds) {
              const d = registrationDetails.get(`${q.eventId}:${registrationId}`),
                r = registrations.get(String(q.eventId))?.find((r) => r.id === registrationId);
              if (
                r?.state !== "registered" ||
                !object(d?.consents) ||
                d.consents.photos !== true ||
                d.consents.participation !== true
              )
                fail("failed-precondition");
            }
          } else fail("invalid-argument");
          const id = await hash([scope.uid, q.operationId]),
            rows = photos.get(String(q.eventId)) ?? [];
          rows.push({
            id,
            mime: q.mime,
            size: atob(q.base64).length,
            createdAt: timestamp,
            subjectEvidence: "OPERATOR_DECLARATION",
          });
          photos.set(String(q.eventId), rows);
          result = { version: 1, status: "completed", photoId: id };
        }
        // No fake signed URL or real Storage connection in a design fixture.
        if (action === "getPhotoLink") fail("unavailable");
      }
      if (service === "notices") {
        if (!events.has(String(q.eventId))) fail("not-found");
        const id =
          action === "prepareNotice" ? await hash([scope.uid, q.operationId]) : String(q.noticeId);
        let n = notices.get(id);
        if (action === "prepareNotice" && !n) {
          if (
            !Array.isArray(q.registrationIds) ||
            !q.registrationIds.length ||
            q.registrationIds.length > 20 ||
            !q.registrationIds.every((id) =>
              registrations.get(String(q.eventId))?.some((r) => r.id === id),
            )
          )
            fail("invalid-argument");
          n = {
            version: 1,
            noticeId: id,
            state: "prepared",
            channel: q.channel,
            counts: {
              eligible: 0,
              consent_unavailable: q.registrationIds.filter((id) => {
                const d = registrationDetails.get(`${q.eventId}:${id}`);
                return !object(d?.consents) || d.consents[String(q.channel)] !== true;
              }).length,
              contact_unavailable: 0,
              ownership_unverified: q.registrationIds.filter((id) => {
                const d = registrationDetails.get(`${q.eventId}:${id}`);
                return object(d?.consents) && d.consents[String(q.channel)] === true;
              }).length,
            },
            eligibilityScope: "REGISTRATION_ONLY",
            eventState: "active",
            delivery: {
              pending: q.registrationIds.length,
              processing: 0,
              accepted: 0,
              failed: 0,
              uncertain: 0,
              blocked: 0,
            },
            transport: "not_configured",
            notice: "Preparação não é envio.",
          };
          notices.set(id, n);
          noticeMetadata.set(id, {
            eventId: String(q.eventId),
            registrationIds: q.registrationIds as string[],
            eventRevision: Number(events.get(String(q.eventId))!.revision),
          });
        }
        const metadata = noticeMetadata.get(id);
        if (!n || !metadata || metadata.eventId !== q.eventId) fail("not-found");
        const freshEvent = events.get(metadata.eventId)!;
        n.eventState = !freshEvent.active
          ? "inactive"
          : freshEvent.revision !== metadata.eventRevision
            ? "changed"
            : "active";
        const counts = {
          eligible: 0,
          consent_unavailable: 0,
          contact_unavailable: 0,
          ownership_unverified: 0,
        };
        for (const registrationId of metadata.registrationIds) {
          const detail = registrationDetails.get(`${q.eventId}:${registrationId}`),
            row = registrations.get(String(q.eventId))?.find((r) => r.id === registrationId);
          if (
            row?.state !== "registered" ||
            !object(detail?.consents) ||
            detail.consents.participation !== true ||
            detail.consents[String(n.channel)] !== true
          )
            counts.consent_unavailable++;
          else if (!(n.channel === "email" ? detail.email : detail.phone))
            counts.contact_unavailable++;
          else counts.ownership_unverified++;
        }
        n.counts = counts;
        if (action === "cancelNotice") n.state = "cancelled";
        result = clone(n);
      }
      if (service === "briefs") {
        if (action === "getBrief" || action === "createReport") {
          if (
            !object(q.config) ||
            !Array.isArray(q.config.years) ||
            !q.config.years.length ||
            !q.config.years.every((y) => scope.years.includes(Number(y)))
          )
            fail("invalid-argument");
          const config = q.config as Wire & { years: number[] };
          if (
            (Array.isArray(config.eventIds) &&
              config.eventIds.length &&
              !scope.permissions.includes("politica.eventos.read")) ||
            (Array.isArray(config.legislative) &&
              config.legislative.length &&
              !scope.permissions.includes("legislativo.proposicoes.read"))
          )
            fail("permission-denied");
          const citations = config.years.map((y) => ({
              id: `budget:${y}`,
              year: y,
              generatedAt: scenario === "insufficient" ? null : timestamp,
              status: scenario === "insufficient" ? "unavailable" : "partial",
              evidence:
                scenario === "insufficient"
                  ? null
                  : { scopeId: "synthetic-author", contentHash: "a".repeat(64) },
            })),
            content = {
              kind: "FACTUAL_BRIEF",
              generator: "DETERMINISTIC_V1",
              body: `Resumo factual sintético · ${config.years.join(", ")}\n\n${config.uf ? `Recorte: ${config.municipality ?? config.uf}. Métricas globais não foram atribuídas ao território.` : "Cobertura parcial de orçamento. Os indicadores de dotação, empenho, liquidação e pagamento permanecem separados."}\n\nValores ausentes não são zero. Posição ${timestamp}.\n\nMaterial para conferência humana, sem confirmação de crédito ou entrega física. [budget:${config.years[0]}]`,
              facts: {
                budget: {
                  coverage: scenario === "insufficient" ? "unavailable" : "partial",
                  metrics: [],
                  citations,
                },
                events: [],
                legislative: [],
              },
              questions: ["Quais fontes precisam ser atualizadas antes de interpretar o recorte?"],
              actionsExecuted: false,
              notice:
                "Material factual para revisão. Valores publicados não confirmam crédito bancário, conclusão de obra ou entrega física.",
            };
          if (action === "getBrief") result = { version: 1, ...content };
          else {
            const id = await hash([scope.uid, q.operationId]);
            reports.set(id, {
              version: 1,
              reportId: id,
              config: clone(config),
              createdAt: timestamp,
              ...content,
            });
            result = { version: 1, status: "completed", operationId: q.operationId, reportId: id };
          }
        }
        if (action === "getReport")
          result = clone(reports.get(String(q.reportId)) ?? fail("not-found"));
        if (action === "exportReport") {
          const report = reports.get(String(q.reportId)) ?? fail("not-found"),
            format = String(q.format);
          if (!["txt", "json", "pdf"].includes(format)) fail("invalid-argument");
          let bytes: Uint8Array;
          if (format === "pdf") {
            const pdf = await PDFDocument.create(),
              font = await pdf.embedFont(StandardFonts.Helvetica);
            let p = pdf.addPage(),
              y = 780;
            p.drawText("Relatório sintético · sem valor oficial", { x: 45, y, size: 16, font });
            y -= 34;
            const body = String(report.body) + "\n\n" + String(report.notice);
            for (const paragraph of body.split("\n")) {
              let line = "";
              for (const word of paragraph.split(" ")) {
                const proposed = line ? line + " " + word : word;
                if (font.widthOfTextAtSize(proposed, 11) > 500 && line) {
                  if (y < 50) {
                    p = pdf.addPage();
                    y = 780;
                  }
                  p.drawText(line, { x: 45, y, size: 11, font });
                  y -= 17;
                  line = word;
                } else line = proposed;
              }
              if (y < 50) {
                p = pdf.addPage();
                y = 780;
              }
              if (line) p.drawText(line, { x: 45, y, size: 11, font });
              y -= 22;
            }
            bytes = await pdf.save();
          } else
            bytes = new TextEncoder().encode(
              format === "txt" ? String(report.body) : JSON.stringify(report, null, 2),
            );
          result = {
            version: 1,
            reportId: q.reportId,
            filename: `relatorio-${q.reportId}.${format}`,
            mime:
              format === "pdf"
                ? "application/pdf"
                : format === "txt"
                  ? "text/plain; charset=utf-8"
                  : "application/json; charset=utf-8",
            base64: base64(bytes),
            sha256: await hash(new TextDecoder().decode(bytes)),
            sourceContentHash: await hash(report),
            ...(format === "pdf" ? { pages: 1 } : {}),
          };
          if (format === "pdf")
            result.sha256 = Array.from(
              new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes))),
            )
              .map((x) => x.toString(16).padStart(2, "0"))
              .join("");
        }
      }
      if (service === "exports") {
        if (action === "createExport") {
          if (!reports.has(String(q.reportId))) fail("not-found");
          const id = await hash([scope.tenantId, scope.uid, q.operationId]);
          result = {
            version: 1,
            jobId: id,
            operationId: q.operationId,
            reportId: q.reportId,
            format: q.format,
            state: "queued",
            attempts: 0,
            createdAt: timestamp,
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            reason: null,
            file: null,
          };
          jobs.set(id, result);
        } else {
          const job = jobs.get(String(q.jobId)) ?? fail("not-found");
          if (action === "getExport") {
            if (job.state === "queued") job.state = "processing";
            else if (job.state === "processing") {
              job.state = "failed";
              job.reason = "SYNTHETIC_NO_STORAGE";
            }
            result = clone(job);
          }
          if (action === "cancelExport") {
            job.state = "cancelled";
            result = clone(job);
          }
          if (action === "getExportDownload") fail("unavailable");
        }
      }
      if (service === "coach" && action === "generate") {
        if (
          !Array.isArray(q.years) ||
          !q.years.length ||
          !q.years.every((y) => scope.years.includes(Number(y)))
        )
          fail("invalid-argument");
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          selection: "DETERMINISTIC_INSUFFICIENT_CONTEXT",
          focus: q.focus ?? "all",
          years: q.years,
          questions: q.years.map((y) => ({
            id: `refresh:${y}`,
            kind: "MISSING_SNAPSHOT",
            question: `O retrato de ${y} precisa ser atualizado antes da análise?`,
            citationIds: [`budget:${y}`],
          })),
          citations: q.years.map((y) => ({
            id: `budget:${y}`,
            year: y,
            generatedAt: null,
            status: "unavailable",
            evidence: null,
          })),
          sourceContentHash: "b".repeat(64),
          generatedAt: timestamp,
          additionalQuestions: 0,
          actionsExecuted: false,
          notice:
            "Contexto sintético insuficiente. Nenhum modelo foi chamado; valores ausentes não são zero.",
        };
      }
      if (!result) fail("invalid-argument");
      if (q.operationId) {
        receipts.set(operationKey, { request: JSON.stringify(q), result: clone(result) });
        if (scenario === "uncertain") fail("unavailable");
      }
      if (scenario === "malformed" && !q.operationId)
        return { version: 999, items: [{ id: "invalid" }] };
      return clone(result);
    },
  };
  return { source, audit };
}
