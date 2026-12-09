/** @param {unknown} value */
export function officialEventText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<\/?(?:p|div|br)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\r/g, '')
    .replace(/\n[\t ]*\n+/g, '\n')
    .trim();
}

/** @param {string} text */
export function officialEventHeading(text) {
  const firstLine = text.split('\n').map((line) => line.trim()).find(Boolean);
  if (!firstLine) return 'Título não informado pela fonte';
  return firstLine.length > 200 ? `${firstLine.slice(0, 197).trimEnd()}…` : firstLine;
}
