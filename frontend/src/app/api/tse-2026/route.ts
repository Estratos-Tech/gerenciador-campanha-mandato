import { BRAZIL_STATES, TSE_OFFICES, type TseCandidate, type TseResult } from "@/lib/tse-results";
import raData from "@/data/tse-df-ra-2026.json";

type Raw = Record<string, any>;
const base = "https://resultados.tse.jus.br/oficial/ele2026";
const stateCodes = new Set(BRAZIL_STATES.map(([code]) => code));
const number = (value: unknown) => Number(value || 0) || 0;

function parseCandidates(raw: Raw): TseCandidate[] {
  const office = Array.isArray(raw.carg) ? raw.carg[0] : undefined;
  const candidates: TseCandidate[] = [];
  for (const alliance of office?.agr || []) for (const party of alliance.par || []) for (const candidate of party.cand || []) {
    candidates.push({
      number: String(candidate.n || ""), sequence: String(candidate.sqcand || ""),
      name: String(candidate.nm || ""), ballotName: String(candidate.nmu || candidate.nm || ""),
      party: String(party.sg || alliance.com || ""), votes: number(candidate.vap),
      percent: Number(String(candidate.pvapn ?? candidate.pvap ?? "0").replace(",", ".")) || 0,
      status: String(candidate.st || ""), elected: String(candidate.e || "").toLowerCase() === "s",
    });
  }
  return candidates.sort((a, b) => b.votes - a.votes || a.ballotName.localeCompare(b.ballotName, "pt-BR"));
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind") || "result";
  const uf = params.get("uf") || "df";
  const office = TSE_OFFICES.find(item => item.code === (params.get("office") || "6"));
  const turn = params.get("turn") || "1";
  const city = params.get("city") || "";
  if (!stateCodes.has(uf as typeof BRAZIL_STATES[number][0]) && uf !== "br") return Response.json({ error: "UF inválida." }, { status: 400 });
  if (!office || !["1", "2"].includes(turn) || (turn === "2" && !["1", "3"].includes(office.code)) || !/^\d{0,7}$/.test(city) || (city && uf === "br") || (uf === "br" && office.code !== "1") || (uf === "df" && office.code === "7") || (uf !== "df" && office.code === "8"))
    return Response.json({ error: "Recorte eleitoral inválido." }, { status: 400 });

  if (kind === "ra") {
    const candidate = params.get("candidate") || "";
    if (uf !== "df" || turn !== "1" || city || !/^\d{1,5}$/.test(candidate)) return Response.json({ error: "Recorte por RA inválido." }, { status: 400 });
    const entry = (raData.candidates as Record<string, { candidateName: string; totalVotes: number; unmappedVotes: number; regions: { ra: string; votes: number }[] }>)[`${office.code}-${candidate}`];
    return Response.json({ source: raData.source, generatedAt: raData.generatedAt, builtAt: raData.builtAt, candidate: entry || null });
  }

  let url: string;
  if (kind === "cities") {
    if (uf === "br") return Response.json([]);
    url = `${base}/6259/config/mun-e006259-cm.json`;
  } else if (kind === "result") {
    const election = turn === "2" ? (office.code === "1" ? "6258" : "6260") : office.election;
    const segment = uf === "br" ? "br/br" : `${uf}/${uf}${city}`;
    url = `${base}/${election}/dados/${segment}-c${office.code.padStart(4, "0")}-e${election.padStart(6, "0")}-u.json`;
  } else return Response.json({ error: "Consulta inválida." }, { status: 400 });

  try {
    const response = await fetch(url, { next: { revalidate: 60 }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) return Response.json({ error: response.status === 404 ? "O TSE ainda não publicou este recorte." : "O TSE está indisponível para este recorte." }, { status: 502 });
    const raw: Raw = await response.json();
    if (kind === "cities") {
      const state = (raw.abr || []).find((item: Raw) => String(item.cd).toLowerCase() === uf);
      return Response.json((state?.mu || []).map((item: Raw) => ({ code: String(item.cd), name: String(item.nm) })));
    }
    const result: TseResult = {
      generatedAt: `${raw.dg || ""} ${raw.hg || ""}`.trim(), totalized: String(raw.and || "").toLowerCase() === "f",
      countingStarted: number(raw.s?.st) > 0 || String(raw.and || "").toLowerCase() === "f",
      scopeName: city ? `${raw.nmabr || city}/${uf.toUpperCase()}` : uf === "br" ? "Brasil" : BRAZIL_STATES.find(([code]) => code === uf)?.[1] || uf.toUpperCase(),
      candidates: parseCandidates(raw),
      statistics: { eligibleVoters: number(raw.e?.te), turnout: number(raw.e?.c), abstentions: number(raw.e?.a), blankVotes: number(raw.v?.vb), nullVotes: number(raw.v?.tvn ?? raw.v?.vn), validVotes: number(raw.v?.vv) },
    };
    return Response.json(result);
  } catch {
    return Response.json({ error: "Não foi possível consultar o arquivo oficial do TSE." }, { status: 502 });
  }
}
