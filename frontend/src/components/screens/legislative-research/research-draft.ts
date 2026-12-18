export type ResearchDraftSource = {
  id: string;
  topic: string;
  checkedAt: string;
  rows: Array<{ id: string; source: string; title: string; url: string }>;
  analysis?: { ideas: Array<{ title: string; gap: string; proposal: string; differences: string; review: string; evidenceIds: string[] }> };
};

/** Editable preparation only. The user still reviews and saves through the draft contract. */
export function prepareResearchDraft(source: ResearchDraftSource, searchId: string) {
  if (source.id !== searchId || !source.analysis?.ideas.length || !Array.isArray(source.rows))
    throw Error('A pesquisa precisa ter uma análise com IA concluída antes de levar para a minuta.');
  const chunks = ['BASE PRELIMINAR PARA REVISÃO DA EQUIPE\nEste conteúdo é uma análise de apoio, não um texto legislativo validado.\n\nPesquisa de origem: ' + source.id + '\nTema: ' + source.topic + '\nConsulta: ' + source.checkedAt];
  let size = chunks[0].length, limited = false;
  const append = (text: string) => { if (size + text.length + 2 > 48000) { limited = true; return; } chunks.push(text); size += text.length + 2; };
  const cited = new Set<string>();
  source.analysis.ideas.forEach((idea,index) => {
    const fields = [['Ideia',idea.title],['Hipótese de lacuna',idea.gap],['Proposta preliminar',idea.proposal],['Comparação',idea.differences],['Revisão necessária',idea.review]];
    append('IDEIA ' + (index + 1) + '\n' + fields.map(([label,value]) => { if (value.length > 1200) limited = true; return label + ': ' + value.slice(0,1200); }).join('\n'));
    idea.evidenceIds.forEach(id => cited.add(id));
  });
  append('REFERÊNCIAS OFICIAIS CITADAS NA ANÁLISE');
  for (const id of cited) {
    const row = source.rows.find(item => item.id === id);
    if (!row) continue;
    try {
      const url = new URL(row.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port || !/(?:^|\.)(?:gov|leg)\.br$/i.test(url.hostname)) continue;
      append(row.title.slice(0,500) + ' — ' + row.source.slice(0,100) + '\n' + url.href);
    } catch { /* Invalid historical references are not promoted to official links. */ }
  }
  if (limited) chunks.push('Alguns trechos ou referências foram abreviados para caber no editor. Confira a análise completa no histórico da Pesquisa Legislativa, pesquisa ' + searchId + '.');
  return { title: ('Minuta — ' + (source.topic || source.analysis.ideas[0].title)).slice(0,200), body: chunks.join('\n\n'), limited };
}
