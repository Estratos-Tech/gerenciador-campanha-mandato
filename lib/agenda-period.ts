const campaignEnd = Date.parse('2026-10-06T00:00:00-03:00');

export function agendaDateAllowed(milliseconds: number, mandate: boolean) {
  return Number.isFinite(milliseconds) && (mandate || milliseconds < campaignEnd);
}
