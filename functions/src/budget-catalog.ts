import { json, normalize } from './amendments-core';
import {observedFetch} from './observability';

// Public endpoints used by the Câmara's own LOA search form. Internal codPL
// values are discovered from that form, never inferred from the fiscal year.
export const loaBase = 'https://www.camara.leg.br/orcamento-da-uniao/loa';
export type BudgetAuthor = { name: string; code: string; source: string; year: number };
export async function officialHtml(url: string): Promise<string> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    let r: Response;
    try {
      r = await observedFetch(url, { signal: AbortSignal.timeout(25000) },
        { provider: 'camara', source: 'camara-orcamento', attempt });
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 250));
      continue;
    }
    if (!r.ok) {
      if (r.status >= 500 && attempt === 1) {
        await r.body?.cancel();
        await new Promise(resolve => setTimeout(resolve, 250));
        continue;
      }
      throw new Error(`Consulta da Câmara indisponível (HTTP ${r.status}).`);
    }
    const text = await r.text();
    if (text.length > 2000000) throw new Error('Resposta da Câmara excedeu o limite de leitura.');
    return text;
  }
  throw new Error('Consulta da Câmara indisponível.');
}
export function parseBudgetYears(html: string): Map<number, string> {
  const select = html.match(/<select\b[^>]*id=["']parameter__ano["'][^>]*>([\s\S]*?)<\/select>/i)?.[1];
  if (!select) throw new Error('O formato do catálogo da Câmara mudou.');
  const years = new Map<number, string>();
  for (const m of select.matchAll(/<option\b[^>]*value\s*=\s*["']?(\d{4})\|\|(\d+)(?=["'\s>])/gi)) {
    if (years.has(Number(m[1])) && years.get(Number(m[1])) !== m[2]) throw new Error('Ano ambíguo no catálogo.');
    years.set(Number(m[1]), m[2]);
  }
  if (!years.size) throw new Error('Catálogo de exercícios vazio.');
  return years;
}
let yearsCache: { until: number; years: Map<number, string> } | undefined;
let yearsPending:Promise<Map<number,string>>|undefined;
export async function budgetYears() {
  if (yearsCache && yearsCache.until > Date.now()) return yearsCache.years;
  if(yearsPending)return yearsPending;
  yearsPending=(async()=>{const years=parseBudgetYears(await officialHtml(`${loaBase}/emendas`));yearsCache={until:Date.now()+300000,years};return years;})();
  try{return await yearsPending;}finally{yearsPending=undefined;}
}
export function parseAuthors(value: unknown, year: number): BudgetAuthor[] {
  if (!Array.isArray(value)) throw new Error('Formato inesperado dos autores da Câmara.');
  const rows = new Map<string, BudgetAuthor>();
  for (const p of value) {
    if (typeof p?.codAutor !== 'string' || !/^\d{4}$/.test(p.codAutor) ||
        typeof p?.nomAbrevAutor !== 'string' || !p.nomAbrevAutor.trim()) {
      throw new Error('Identificação incompleta de autor; catálogo não utilizado.');
    }
    const name = p.nomAbrevAutor.trim();
    const old = rows.get(p.codAutor);
    if (old && old.name !== name) throw new Error('Identificação ambígua de autor no exercício.');
    rows.set(p.codAutor, { code: p.codAutor, name, year, source: 'camara-loa' });
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
const cache = new Map<number, { until: number; rows: BudgetAuthor[] }>();
const pendingAuthors=new Map<number,Promise<BudgetAuthor[]>>();
export async function budgetStage(year: number, description: string) {
  const stages = await json(`${loaBase}/emendas-loa/momentos?ano=${year}`);
  if (!Array.isArray(stages)) throw new Error('Etapas da LOA indisponíveis.');
  const matches = stages.filter(s => normalize(s.desMomento) === normalize(description));
  if (matches.length !== 1 || !/^\d+$/.test(matches[0].numMomento)) throw new Error(`Etapa ${description} indisponível para ${year}.`);
  return String(matches[0].numMomento);
}
export async function loaAuthors(year: number): Promise<BudgetAuthor[]> {
  const old = cache.get(year);
  if (old && old.until > Date.now()) return old.rows;
  const pending=pendingAuthors.get(year);if(pending)return pending;
  const work=(async()=>{
    const id = (await budgetYears()).get(year);
    if (!id) throw new Error(`A Câmara ainda não disponibilizou o catálogo da LOA ${year}.`);
    // Presented amendments include authors beyond special transfers and are not
    // restricted to parliamentarians who still hold office today.
    const stage = await budgetStage(year, 'Emendas Apresentadas');
    const rows = parseAuthors(await json(`${loaBase}/emendas-loa/autores?${new URLSearchParams({ codPL: id, numMomento: stage })}`), year);
    if (cache.size >= 20) cache.clear();
    cache.set(year, { until: Date.now() + 300000, rows });
    return rows;
  })();
  pendingAuthors.set(year,work);try{return await work;}finally{pendingAuthors.delete(year);}
}
