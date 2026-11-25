import type { Unified } from "./amendments-types";

export const stateByIbgeCode: Record<string, string> = {
  "11": "RO",
  "12": "AC",
  "13": "AM",
  "14": "RR",
  "15": "PA",
  "16": "AP",
  "17": "TO",
  "21": "MA",
  "22": "PI",
  "23": "CE",
  "24": "RN",
  "25": "PB",
  "26": "PE",
  "27": "AL",
  "28": "SE",
  "29": "BA",
  "31": "MG",
  "32": "ES",
  "33": "RJ",
  "35": "SP",
  "41": "PR",
  "42": "SC",
  "43": "RS",
  "50": "MS",
  "51": "MT",
  "52": "GO",
  "53": "DF",
};

const validStates = new Set(Object.values(stateByIbgeCode));
export function municipalityKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR").replace(/[’'`]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
function displayName(current: string, candidate: string) {
  const quality = (name: string) => Number(/[a-z]/.test(name)) * 2 + Number(/[À-ÿ’']/u.test(name));
  return quality(candidate) > quality(current) ? candidate : current;
}
const cleanPlace = (value: string | undefined) => {
  const place = value?.replace(/\s+/g, " ").trim() || "";
  return /^(?:n[aã]o informad[ao]|sem informa[cç][aã]o|nacional)$/i.test(place)
    ? ""
    : place;
};

export function publishedAmendmentLocation(record: Unified["rows"][number]) {
  const structured = record as typeof record & {
    municipality?: string;
    uf?: string;
  };
  let municipality = cleanPlace(structured.municipality);
  let uf = structured.uf?.trim().toUpperCase() || "";
  const explicit = record.detail.match(
    /\bMunic[ií]pio:\s*([^;\n.]+?)\s*;\s*UF:\s*([A-Z]{2})\b/i,
  );
  if (explicit) {
    municipality ||= cleanPlace(explicit[1]);
    uf ||= explicit[2].toUpperCase();
  }
  if (!uf)
    uf = record.detail.match(/\bUF:\s*([A-Z]{2})\b/i)?.[1]?.toUpperCase() || "";
  return validStates.has(uf) ? { uf, municipality } : null;
}

export type AmendmentMapState = {
  uf: string;
  amendments: string[];
  municipalities: { name: string; amendments: string[] }[];
};

export const municipalityIndicatorKeys = [
  "budget",
  "indications",
  "proposals",
  "committed",
  "paid",
  "withoutCommitment",
  "excessIndication",
  "indicatedNotCommitted",
] as const;

/** Sums only confirmed amendment indicators; the result is not a municipal allocation. */
export function summarizeMunicipalityIndicators(
  amendments: readonly string[],
  rows: readonly Unified[],
) {
  const byAmendment = new Map(rows.map((row) => [row.amendment, row]));
  const unique = [...new Set(amendments)]
    .map((amendment) => byAmendment.get(amendment))
    .filter((row): row is Unified => !!row);
  return Object.fromEntries(
    municipalityIndicatorKeys.map((key) => {
      const confirmed = unique
        .map((row) => row.financial?.metrics[key])
        .filter(
          (metric) =>
            metric?.coverage === "confirmed" &&
            metric.amount !== null &&
            Number.isFinite(metric.amount),
        );
      return [
        key,
        {
          amount: confirmed.length
            ? confirmed.reduce((total, metric) => total + metric!.amount!, 0)
            : null,
          confirmed: confirmed.length,
          total: unique.length,
        },
      ];
    }),
  ) as Record<
    (typeof municipalityIndicatorKeys)[number],
    { amount: number | null; confirmed: number; total: number }
  >;
}

/** Only explicit geography published in a row is projected; names never imply a location. */
export function buildAmendmentMap(rows: readonly Unified[]) {
  const unique = [...new Map(rows.map((row) => [row.amendment, row])).values()];
  const states = new Map<string, Map<string, { name: string; amendments: Set<string> }>>();
  const mappedAmendments = new Set<string>();
  for (const row of unique) {
    for (const record of row.rows) {
      if (
        record.amendment !== row.amendment ||
        (record.year !== undefined && record.year !== row.essential.year)
      )
        continue;
      const location = publishedAmendmentLocation(record);
      if (!location) continue;
      mappedAmendments.add(row.amendment);
      const municipalities =
        states.get(location.uf) || new Map<string, { name: string; amendments: Set<string> }>();
      const locality = location.municipality || "Município não publicado";
      const key = municipalityKey(locality);
      const entry = municipalities.get(key) || { name: locality, amendments: new Set<string>() };
      entry.name = displayName(entry.name, locality);
      entry.amendments.add(row.amendment);
      municipalities.set(key, entry);
      states.set(location.uf, municipalities);
    }
  }
  const stateRows: AmendmentMapState[] = [...states].map(
    ([uf, municipalities]) => ({
      uf,
      amendments: [
        ...new Set([...municipalities.values()].flatMap((item) => [...item.amendments])),
      ],
      municipalities: [...municipalities]
        .map(([, item]) => ({ name: item.name, amendments: [...item.amendments] }))
        .sort(
          (left, right) =>
            right.amendments.length - left.amendments.length ||
            nameOrder(left.name, right.name),
        ),
    }),
  );
  stateRows.sort(
    (left, right) =>
      right.amendments.length - left.amendments.length ||
      nameOrder(left.uf, right.uf),
  );
  return {
    states: stateRows,
    mapped: mappedAmendments.size,
    unmapped: Math.max(0, unique.length - mappedAmendments.size),
    total: unique.length,
  };
}

function nameOrder(left: string, right: string) {
  return left.localeCompare(right, "pt-BR");
}
