/** Public TSE snapshots. No tenant or personal identifiers are present in these files. */
const files = new Map<string, Promise<any>>();
async function read(path: string) {
  if (!files.has(path)) {
    if (files.size >= 4) files.delete(files.keys().next().value!);
    files.set(
      path,
      fetch(`/data/mandate-history/${path}`)
        .then(async (r) => {
          if (!r.ok || !r.headers.get('content-type')?.includes('json'))
            throw Error('Base histórica indisponível. Tente novamente.');
          return r.json();
        })
        .catch((e) => {
          files.delete(path);
          throw e;
        }),
    );
  }
  return files.get(path)!;
}
export const ELECTION_YEARS = [
  2026,
  ...Array.from({ length: 19 }, (_, i) => 2024 - i * 2).filter(
    (y) => y >= 1990,
  ),
];
export async function loadMandateHistory(
  year: number,
  uf = 'br',
  municipality?: string,
) {
  if (!ELECTION_YEARS.includes(year) || !/^[a-z]{2}$/.test(uf))
    throw Error('Ano ou UF inválidos.');
  const empty = (message: string) => ({
    data: { rows: [], warnings: [message], note: `Eleição de ${year} · TSE` },
  });
  if (year === 1992)
    return empty(
      'A base nacional de candidatos de 1992 não está disponível no catálogo consultado do TSE. Não é possível confirmar os eleitos por esta fonte.',
    );
  if (year === 2026) throw Error('Use a consulta de resultados de 2026.');
  const municipal = year % 4 === 0;
  if (municipal && !municipality)
    return empty(
      uf === 'df'
        ? 'O Distrito Federal não possui eleições para prefeito e vereador.'
        : 'Eleição municipal: selecione um estado e um município para consultar os eleitos.',
    );
  if (!municipal && municipality)
    return empty(
      'Neste ano houve eleição geral, não municipal. Volte ao estado para ver os eleitos ou selecione um ano de eleição municipal.',
    );
  let city: any;
  if (municipality) {
    const mapping = await read('municipalities.json');
    city = mapping[municipality];
    if (!city || city.uf !== uf)
      return empty(
        'Não foi possível vincular este município ao código eleitoral do TSE.',
      );
  }
  const data = await read(`${year}/${uf}.json`);
  const rows = data.rows
    .filter((r: any) =>
      municipality
        ? r.municipalityTse === String(city.tse).padStart(5, '0')
        : !r.municipalityTse,
    )
    .map((r: any) => ({
      ...r,
      url: data.source,
      photoUrl:
        year === 2024
          ? `https://resultados.tse.jus.br/oficial/ele2024/619/fotos/${uf}/${r.id}.jpeg`
          : '',
    }));
  const warnings = [...data.warnings];
  if (!rows.length)
    warnings.push(
      'Não há eleitos identificados para este recorte na base. Isso não comprova que não existiam representantes.',
    );
  return {
    data: {
      rows,
      warnings,
      note: `Eleitos na eleição de ${year} · fonte: TSE (${data.generatedAt}). Esta lista é um resultado eleitoral, não uma confirmação de exercício em cada data. Substituições, falecimentos, cassações e eleições suplementares não estão incluídos. O mapa usa os limites municipais atuais.`,
    },
  };
}
