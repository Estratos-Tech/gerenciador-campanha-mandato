const publicationDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });
const publicationTime = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/** A data da fonte pode ter apenas o dia; nesse caso não atribuímos um horário. */
export function sourcePublication(value?: string, dateOnly = false): string {
  if (!value) return 'não informada';
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!day) return 'não informada';
  const isoDay = `${day[1]}-${day[2]}-${day[3]}`;
  const calendarDay = new Date(`${isoDay}T12:00:00Z`);
  if (Number.isNaN(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== isoDay) return 'não informada';
  const formattedDay = `${day[3]}/${day[2]}/${day[1]}`;
  if (dateOnly || !/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return `${formattedDay} (horário não informado)`;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return `${formattedDay} (horário não informado)`;
  return `${publicationDate.format(instant)} às ${publicationTime.format(instant)}`;
}
