/** A legacy status describes the stored snapshot, not the availability of the 2026 public connector. */
export const fnasAwaitingCollection = (source:string,status:string,year:number) =>
  source === 'fnas' && year === 2026 && (status === 'not_connected' || status === 'never_checked');

export const fnasAwaitingCollectionMessage =
  'Este retrato ainda não contém coleta FNAS materializada. Atualize todas as fontes para consultar os painéis públicos EstruturaSUAS e FNAS; a ausência de linhas não confirma ausência de repasses.';
