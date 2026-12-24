import { createHash } from "node:crypto";
import { normalizeMatchText, type MonitorEvent } from "./legislative-monitor-core";
const months = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const validDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day)) &&
  new Date(day).toISOString().slice(0, 10) === day;

export function parseDouActDescriptor(title: string) {
  const normalized = normalizeMatchText(title)
    .replace(/\bn\.?[º°]/g, "n")
    .replace(/\bn\.?o(?=\s*\d)/g, "n")
    .replace(/\.$/, "");
  const match = normalized.match(
    /^(portaria|decreto|medida provisoria)\s+(?:([a-z][a-z0-9/.-]*)\s+)?n[.o]?\s*([\d.]+),?\s+de\s+(\d{1,2})\s+de\s+([a-z]+)\s+de\s+(\d{4})(?:\s*\(\*\))?$/,
  );
  if (!match || !/^(?:\d{1,3}(?:\.\d{3})+|\d{1,12})$/.test(match[3])) return undefined;
  const number = match[3].replaceAll(".", "").replace(/^0+(?=\d)/, "");
  const month = months.indexOf(match[5]) + 1;
  const actDate = `${match[6]}-${String(month).padStart(2, "0")}-${match[4].padStart(2, "0")}`;
  if (!number || number === "0" || !validDay(actDate)) return undefined;
  return { type: match[1], series: match[2] || "", number, actDate };
}

/** Human-approved composite identity. Page and native IDs remain provenance, not inferred numeric aliases. */
export function buildDouActIdentity(input: {
  title: string;
  date: string;
  edition: string;
  section: string;
  hierarchy: string[];
}) {
  const descriptor = parseDouActDescriptor(input.title);
  if (
    !descriptor ||
    !validDay(input.date) ||
    descriptor.actDate > input.date ||
    !Array.isArray(input.hierarchy) ||
    !input.hierarchy.every((value) => typeof value === "string" && value.trim())
  )
    return undefined;
  const section = /^(?:do1e|do1_extra_[a-z])$/i.test(input.section)
    ? "do1e"
    : /^do1$/i.test(input.section)
      ? "do1"
      : undefined;
  const edition = String(input.edition ?? "")
    .trim()
    .replace(/^0+(?=\d)/, "");
  if (!section || !(section === "do1" ? /^[1-9]\d*$/ : /^[1-9]\d*-[A-Z]$/).test(edition))
    return undefined;
  const extraLetter = input.section.match(/^do1_extra_([a-z])$/i)?.[1]?.toUpperCase();
  if (extraLetter && !edition.endsWith(`-${extraLetter}`)) return undefined;
  const hierarchy = input.hierarchy.map(normalizeMatchText);
  const root = hierarchy[0];
  let issuer: string;
  if (descriptor.type === "decreto" || descriptor.type === "medida provisoria") {
    if (root !== "atos do poder executivo" && root !== "presidencia da republica") return undefined;
    issuer = "presidencia da republica";
  } else {
    if (root !== "ministerio da saude" && root !== "ministerio do planejamento e orcamento")
      return undefined;
    if (
      descriptor.series.includes("/") &&
      !descriptor.series.endsWith(root === "ministerio da saude" ? "/ms" : "/mpo")
    )
      return undefined;
    if (!descriptor.series && hierarchy.length < 2) return undefined;
    issuer = descriptor.series ? root : `${root}/${hierarchy.at(-1)}`;
  }
  const fields = {
    issuer,
    ...descriptor,
    publicationDate: input.date,
    edition,
    section,
  };
  const hash = createHash("sha256")
    .update(JSON.stringify(["dou-official-fields-v1", fields]))
    .digest("hex");
  return { method: "derived-official-fields-v1" as const, id: `derived:${hash}`, ...fields };
}

/** Consolidate before matching so additional formats retain both text and provenance. */
export function consolidateDouRepresentations(events: MonitorEvent[]): MonitorEvent[] {
  const groups = new Map<string, MonitorEvent[]>();
  for (const event of events) {
    const key = JSON.stringify([event.subjectId, event.sourceEventId]);
    groups.set(key, [...(groups.get(key) || []), event]);
  }
  return [...groups.values()].map((group) => {
    if (group.length === 1) return group[0];
    const primary = group.find((event) => event.evidence?.rawContentBase64) || group[0];
    const bodies = [
      ...new Set(
        group.flatMap((event) =>
          [event.summary, event.body, event.content].filter((value): value is string => !!value),
        ),
      ),
    ];
    const { content: _content, ...base } = primary;
    return {
      ...base,
      body: bodies.join("\n\n—\n\n"),
      rawPayload: {
        ...(primary.rawPayload && typeof primary.rawPayload === "object"
          ? primary.rawPayload
          : { primary: primary.rawPayload }),
        representations: group.map((event) => ({
          url: event.url,
          payload: event.rawPayload,
          evidence:
            event === primary ? { ...event.evidence, rawContentBase64: undefined } : event.evidence,
        })),
      },
      coverageWarnings: [...new Set(group.flatMap((event) => event.coverageWarnings || []))],
    };
  });
}
