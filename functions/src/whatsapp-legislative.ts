import { topicInput } from './legislative-research-core';
import type { analyzeLegislativeResearch, researchTopic } from './legislative-research';

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function legislativeSuggestionQuestion(question: string, awaitingTopic = false): { topic?: string } | undefined {
  const text = normalize(question);
  if (!/\b(?:projeto(?:s)? de lei|proposta(?:s)? legislativa(?:s)?|anteprojeto)\b/.test(text) ||
      !/\b(?:suger\w*|sugir\w*|sugest\w*|ideia\w*|propon\w*|cri\w*|elabor\w*)\b/.test(text)) {
    if (!awaitingTopic || /\?|\b(?:votos?|eleicoes?|emendas?|resultados?|agenda|relatorio|financeiro|pagamentos?|cancelar)\b/.test(text)) return;
    try { return { topic: topicInput(question.replace(/^(?:sobre|tema[: ]*)\s+/i, '').replace(/[.!]+$/, '')) }; }
    catch { return {}; }
  }
  const match = /\b(?:projetos? de lei|propostas? legislativas?|anteprojeto)\s+(?:sobre|para|pro|pra|com|do|de)\s+(?:o\s+|a\s+)?(?:tema\s+)?(.+)/.exec(text)
    ?? /\btema\s*[:–-]?\s+(.+)/.exec(text);
  if (!match || match.index === undefined) return {};
  const start = match.index + match[0].length - match[1].length;
  try { return { topic: topicInput(question.slice(start).replace(/[?.!]+$/, '')) }; }
  catch { return {}; }
}

export async function legislativeSuggestionAnswer(
  topic: string,
  research: typeof researchTopic,
  analyze: typeof analyzeLegislativeResearch,
): Promise<string> {
  const result = await research(topic);
  if (!result.rows.length) {
    return result.sources.slice(0, 2).every((source) => source.status === 'error')
      ? 'A Câmara e o Senado estão indisponíveis agora. Tente pesquisar esse tema novamente em instantes.'
      : `A busca oficial por “${topic}” não trouxe ementas suficientes para fundamentar uma sugestão. Experimente um sinônimo ou um recorte do tema.`;
  }
  const { ideas } = await analyze(result);
  const idea = ideas[0];
  const references = idea.evidenceIds.map((id) => result.rows.find((row) => row.id === id)).slice(0, 3);
  const coverage = result.sources.filter((source) => source.status !== 'ok').map((source) => source.source);
  return [
    `*Sugestão preliminar de projeto de lei · ${topic}*`,
    idea.title.slice(0, 200),
    `*Possível lacuna:* ${idea.gap.slice(0, 480)}`,
    `*Proposta:* ${idea.proposal.slice(0, 800)}`,
    `*O que comparar:* ${idea.differences.slice(0, 400)}`,
    `*Para revisão da assessoria:* ${idea.review.slice(0, 400)}`,
    '*Referências oficiais*',
    ...references.flatMap((row) => row ? [`${row.title} · ${row.source}\n${row.url}`] : []),
    coverage.length ? `Cobertura parcial: ${coverage.join(', ')}.` : '',
    'A pesquisa por ementas não comprova ineditismo.',
  ].filter(Boolean).join('\n\n');
}
