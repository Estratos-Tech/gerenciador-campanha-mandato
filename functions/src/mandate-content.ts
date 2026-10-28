import { communicationQuery } from './mandate-communication';
import { archiveCandidates, archiveProposals, savePublicProposal } from './tse-proposal-archive';
import { HttpsError } from "firebase-functions/v2/https";
import { XMLParser } from "fast-xml-parser";
const C = "https://dadosabertos.camara.leg.br/api/v2";
const S = "https://legis.senado.leg.br/dadosabertos";
const T = "https://divulgacandcontas.tse.jus.br";
const L = "https://www.camara.leg.br/SitCamaraWS/SessoesReunioes.asmx";
const list = (x: any): any[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
export const normalize = (x: unknown) =>
  String(x || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const cache = new Map<string, { until: number; value: any }>();
async function response(url: string) {
  const r = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "GerenciadorMandato/1.0",
    },
    signal: AbortSignal.timeout(18000),
  });
  if (!r.ok)
    throw new HttpsError(
      "unavailable",
      `Fonte oficial indisponível (HTTP ${r.status}). Tente novamente ou abra o portal oficial.`,
    );
  return r;
}
async function json(url: string) {
  const c = cache.get(url);
  if (c && c.until > Date.now()) return c.value;
  const value = await (await response(url)).json();
  if (cache.size > 128) cache.clear();
  cache.set(url, { until: Date.now() + 300000, value });
  return value;
}
export function validPeriod(start: string, end: string, max = 31) {
  for (const d of [start, end])
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d || "") ||
      !Number.isFinite(Date.parse(d)) ||
      new Date(d).toISOString().slice(0, 10) !== d
    )
      throw new HttpsError("invalid-argument", "Informe datas válidas.");
  if (end < start || (Date.parse(end) - Date.parse(start)) / 86400000 > max)
    throw new HttpsError("invalid-argument", `Selecione até ${max + 1} dias.`);
}
const br = (d: string) => d.split("-").reverse().join("/");
const iso = (d: string) =>
  /^\d{2}\/\d{2}\/\d{4}/.test(d)
    ? d.slice(0, 10).split("/").reverse().join("-")
    : d.slice(0, 10);
export function mentionMatches(text: string, name: string) {
  const n = normalize(name);
  return n.length >= 5 && (" " + normalize(text) + " ").includes(" " + n + " ");
}
export function chamberSpeeches(raw: any) {
  return list(raw.sessoesDiscursos?.sessao).flatMap((s) =>
    list(s.fasesSessao?.faseSessao).flatMap((f) =>
      list(f.discursos?.discurso).map((d) => ({
        id: [s.codigo, d.orador?.numero, d.numeroQuarto, d.numeroInsercao].join(
          "-",
        ),
        author: String(d.orador?.nome || ""),
        date: iso(String(s.data)),
        summary: String(d.sumario || "").replace(/&nbsp;/g, " "),
        keywords: String(d.txtIndexacao || ""),
        url:
          L +
          "/obterInteiroTeorDiscursosPlenario?" +
          new URLSearchParams({
            codSessao: String(s.codigo).trim(),
            numOrador: String(d.orador?.numero),
            numQuarto: String(d.numeroQuarto),
            numInsercao: String(d.numeroInsercao),
          }),
        source: "Câmara",
        kind: "Discurso em Plenário",
      })),
    ),
  );
}
export function senateSpeeches(raw: any) {
  return list(raw.DiscursosSessao?.Sessoes?.Sessao).flatMap((s) =>
    list(s.Pronunciamentos?.Pronunciamento).map((d) => ({
      id: String(d.CodigoPronunciamento),
      author: String(d.NomeAutor || ""),
      date: d.Data,
      summary: String(d.Resumo || ""),
      keywords: String(d.Indexacao || ""),
      url: d.TextoIntegral,
      source: "Senado",
      kind: "Pronunciamento",
      diary: list(d.Publicacoes?.Publicacao).map((p) => ({
        title: p.FontePublicacao,
        url: p.UrlDiario,
        page: p.PaginaInicial,
      })),
    })),
  );
}
export async function contentQuery(data: any) {
  const action = data.action;
  if (action === "proposalCities") {
    if (!/^[a-z]{2}$/.test(data.uf || ""))
      throw new HttpsError("invalid-argument", "UF inválida.");
    const r = await json(
      "https://resultados.tse.jus.br/oficial/ele2024/619/config/mun-e000619-cm.json",
    );
    return {
      rows:
        list(r.abr)
          .find((v) => v.cd === data.uf)
          ?.mu?.map((v: any) => ({ id: v.cd, ibge: v.cdi, name: v.nm })) || [],
    };
  }

  if (action === "communication") {
    validPeriod(data.start, data.end);
    const name = String(data.name || "").trim();
    if (name.length < 5 || name.length > 150)
      throw new HttpsError(
        "invalid-argument",
        "Selecione o parlamentar no cadastro do cliente.",
      );
    return communicationQuery(data);
  }

  if (action === "votes" || action === "laws") {
    validPeriod(data.start, data.end, 366);
    if (action === "laws") {
      const years = [
        ...new Set([data.start.slice(0, 4), data.end.slice(0, 4)]),
      ];
      const results = await Promise.all(
        years.map((y) => json(`${S}/legislacao/lista.json?tipo=LEI&ano=${y}`)),
      );
      const rows = results
        .flatMap((r) => list(r.ListaDocumento?.documentos?.documento))
        .filter(
          (r) =>
            iso(r.dataassinatura) >= data.start &&
            iso(r.dataassinatura) <= data.end,
        )
        .map((r) => ({
          id: r.id,
          title: r.normaNome,
          summary: r.ementa,
          start: iso(r.dataassinatura),
          status: "Lei federal registrada",
          source: "Legislação federal · Senado",
          url: `https://legis.senado.leg.br/norma/${r.id}`,
        }));
      return {
        rows,
        scope:
          "Leis federais por data de assinatura. Aprovação em votação não significa sanção.",
        checkedAt: new Date().toISOString(),
      };
    }
    if (data.source === "senado") {
      const r = await json(
        `${S}/votacao?dataInicio=${data.start}&dataFim=${data.end}`,
      );
      if (!Array.isArray(r))
        throw new HttpsError(
          "unavailable",
          "Formato de votações do Senado não reconhecido.",
        );
      return {
        rows: r.map((v) => ({
          id: String(v.codigoSessaoVotacao),
          title: v.identificacao,
          summary: v.ementa,
          start: v.dataSessao,
          status: v.informeLegislativo?.descricao || v.descricaoVotacao,
          source: "Senado",
          url: `https://www25.senado.leg.br/web/atividade/materias/-/materia/${v.codigoMateria}`,
        })),
        scope:
          "Votações realizadas no Senado; consulte a matéria para tramitação e sanção.",
        checkedAt: new Date().toISOString(),
      };
    }
    const page = Math.max(1, Math.min(100, Number(data.page) || 1));
    const r = await json(
      `${C}/votacoes?` +
        new URLSearchParams({
          dataInicio: data.start,
          dataFim: data.end,
          itens: "100",
          pagina: String(page),
          ordem: "DESC",
          ordenarPor: "dataHoraRegistro",
        }),
    );
    return {
      rows: list(r.dados).map((v) => ({
        id: v.id,
        title: v.proposicaoObjeto || "Votação",
        summary: v.descricao,
        start: v.dataHoraRegistro,
        status:
          v.aprovacao === 1
            ? "Aprovado na votação"
            : v.aprovacao === 0
              ? "Não aprovado na votação"
              : "Consultar resultado",
        source: "Câmara · " + v.siglaOrgao,
        url: v.uriProposicaoObjeto
          ? `https://www.camara.leg.br/propostas-legislativas/${v.uriProposicaoObjeto.split("/").pop()}`
          : v.uri,
      })),
      nextPage: r.links?.some((x: any) => x.rel === "next") ? page + 1 : null,
      scope:
        "Votações realizadas na Câmara. Requerimentos e pareceres também podem ser votados; não são leis sancionadas.",
      checkedAt: new Date().toISOString(),
    };
  }
  if (action === "proposalCandidates" || action === "proposalDocument") {
    const office = String(data.office || "3");
    if (!["1", "3", "5", "6", "7", "8", "11", "13"].includes(office))
      throw new HttpsError("invalid-argument", "Cargo inválido.");
    const year = ["11", "13"].includes(office) ? 2024 : 2026;
    const election = year === 2024 ? "2045202024" : "20322002026";
    const territory =
      office === "1" ? "BR" : String(data.territory || "").toUpperCase();
    if (
      !/^(?:[A-Z]{2}|\d{5})$/.test(territory) ||
      (["11", "13"].includes(office) && !/^\d{5}$/.test(territory))
    )
      throw new HttpsError(
        "invalid-argument",
        "Selecione o estado ou município (código TSE).",
      );
    const note = ["1", "3", "11"].includes(office)
      ? "Plano de governo registrado no TSE. Trechos preservam o texto do documento."
      : "Planos de governo não são exigidos para este cargo. Serão exibidos somente documentos de propostas efetivamente publicados no TSE; projetos de lei não são promessas eleitorais.";
    let uf = office === "1" ? "BR" : territory;
    if (["11", "13"].includes(office)) {
      const geo = await json("https://resultados.tse.jus.br/oficial/ele2024/619/config/mun-e000619-cm.json");
      uf = String(list(geo.abr).find(a => list(a.mu).some(m => String(m.cd) === territory))?.cd || '').toUpperCase();
    }
    if (!/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO|BR)$/.test(uf)) throw new HttpsError('invalid-argument', 'Território não reconhecido pelo TSE.');
    if (action === "proposalCandidates") {
      let rows: any[];
      let source = 'DivulgaCandContas — TSE';
      try {
        const r = await json(`${T}/divulga/rest/v1/candidatura/listar/${year}/${territory}/${election}/${office}/candidatos`);
        if (!Array.isArray(r.candidatos)) throw Error('Catálogo inesperado');
        rows = r.candidatos.map((v: any) => ({ id: String(v.id), name: v.nomeUrna || v.nomeCompleto, party: v.partido?.sigla }));
      } catch {
        rows = await archiveCandidates(year, uf, office, territory);
        source = 'Acervo de candidaturas — Dados Abertos do TSE';
      }
      return { year, scope: note, source, rows: rows.map(r => ({ ...r, office, territory, year, url: `${T}/divulga/#/candidato/${year}/${election}/${territory}/${r.id}` })) };
    }
    const id = String(data.id);
    if (!/^\d{1,18}$/.test(id)) throw new HttpsError('invalid-argument', 'Candidatura inválida.');
    const rows: any[] = [], warnings: string[] = [];
    // Candidate identity is verified in its own election, office and territory before linking a PDF.
    const catalog = await archiveCandidates(year, uf, office, territory);
    if (!catalog.some(r => r.id === id)) throw new HttpsError('not-found', 'Candidatura não localizada nesta eleição, cargo e território.');
    if (!['1','3','11'].includes(office)) return { rows, warnings, scope: note, checkedAt: new Date().toISOString() };
    const archive = await archiveProposals(year, uf, id);
    for (const entry of archive.entries) {
      const doc: any = { id: entry.name, title: 'Plano de governo — ' + year, url: '', sourceUrl: archive.sourceUrl, pages: [], totalPages: null, extraction: 'unavailable' };
      try {
        const bytes = await archive.read(entry);
        doc.url = await savePublicProposal(year, uf, id, entry.name, bytes);
        try {
          const { PDFParse } = await import('pdf-parse');
          const parser = new PDFParse({ data: new Uint8Array(bytes) });
          try {
            const result = await parser.getText();
            doc.pages = result.pages.map(p => ({ page: p.num, text: p.text }));
            doc.totalPages = result.total;
            doc.extraction = doc.pages.some((p: any) => p.text.trim()) ? 'complete' : 'image-only';
          } finally { await parser.destroy(); }
        } catch { warnings.push('O PDF está anexado, mas o texto não pôde ser extraído. Abra o documento completo.'); }
      } catch { warnings.push('Não foi possível disponibilizar um PDF agora. O arquivo original permanece no acervo oficial indicado.'); }
      rows.push(doc);
    }
    return { rows, scope: note, warnings, source: 'Dados Abertos do TSE', sourceUrl: archive.sourceUrl, url: `${T}/divulga/#/candidato/${year}/${election}/${territory}/${id}`, checkedAt: new Date().toISOString() };
  }

  throw new HttpsError("invalid-argument", "Consulta não reconhecida.");
}
