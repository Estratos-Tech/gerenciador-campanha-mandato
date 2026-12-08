import { officialSearchRequest, officialCloseRequest } from './official-source-contract.js';

/** One browser query. Documents live only in its caller's current view. */
export function createOfficialQueryRunner({ api, uuid = () => crypto.randomUUID(), maxBatches = 200, maxRows = 2000 }) {
  let cancelled = false, active = null;
  let waitingTimer, wake;
  const wait = ms => new Promise(resolve => { wake = resolve; waitingTimer = setTimeout(resolve, ms); });
  const close = async target => {
    if (target) await api(officialCloseRequest(target.tenantId, target.queryId)).catch(() => {});
  };
  return {
    async cancel() { cancelled = true; clearTimeout(waitingTimer); wake?.(); const target = active; active = null; await close(target); },
    /** @param {{tenantId:string, sourceIds:string[], start:string, end:string, themes:string, onBatch?:(value:any)=>void}} input */
    async run({ tenantId, sourceIds, start, end, themes, onBatch = () => {} }) {
      const rows = new Map(), reports = new Map();
      let batches = 0, warning = '';
      const snapshot = () => ({ rows: [...rows.values()], reports: [...reports.values()], batches, warning, cancelled });
      try {
        for (const sourceId of sourceIds) {
          if (cancelled || warning) break;
          const target = { tenantId, queryId: uuid() }; active = target;
          let cursor;
          try {
            do {
              if (cancelled) break;
              if (batches >= maxBatches) { warning = 'Limite de leitura atingido; cobertura parcial. Restrinja o período ou as fontes para continuar em uma nova consulta.'; break; }
              const value = await api(officialSearchRequest(tenantId, { sourceId, start, end, themes }, cursor, target.queryId));
              if (cancelled) break;
              batches++;
              for (const row of value.rows || []) {
                const key = sourceId + ':' + row.id;
                if (!rows.has(key) && rows.size >= maxRows) { warning = 'Limite de 2.000 resultados atingido; cobertura parcial. Restrinja o período ou os temas.'; break; }
                rows.set(key, { ...row, sourceId });
              }
              reports.set(sourceId, { ...value, rows: undefined });
              cursor = value.canContinue ? value.cursor : undefined;
              onBatch({ ...snapshot(), currentSource: sourceId });
              if (cancelled) break;
              if (cursor && Number.isFinite(value.retryAfterMs) && value.retryAfterMs > 0) {
                if (value.retryAfterMs > 30000) { warning = `A fonte pediu espera de ${Math.ceil(value.retryAfterMs / 1000)} segundos. Consulta encerrada com cobertura parcial; tente novamente após esse prazo.`; break; }
                await wait(value.retryAfterMs); clearTimeout(waitingTimer); wake = undefined;
              }
            } while (cursor && !warning);
          } catch (cause) {
            if (!cancelled) {
              reports.set(sourceId, { sourceId, status: 'error', error: cause instanceof Error ? cause.message : 'A fonte não respondeu.', canContinue: false });
              onBatch({ ...snapshot(), currentSource: sourceId });
            }
          } finally {
            // Close is also necessary when transport fails before returning its cursor.
            if (cancelled || cursor || reports.get(sourceId)?.status === 'error') await close(target);
            active = null;
          }
        }
        if (cancelled) { rows.clear(); reports.clear(); }
        return snapshot();
      } finally { rows.clear(); reports.clear(); }
    },
  };
}
