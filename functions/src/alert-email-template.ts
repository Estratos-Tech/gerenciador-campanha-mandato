type EmailField = { label: string; value: string; accent?: boolean };
export type AlertEmail = {
  account?: boolean;
  footer?: string;
  category: string;
  title: string;
  description?: string;
  badge?: string;
  fields?: EmailField[];
  detail?: string;
  link?: { label: string; url: string };
  test?: boolean;
};

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]!);

function safeLink(link?: AlertEmail['link']) {
  if (!link) return '';
  try {
    const url = new URL(link.url);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return `<tr><td style="padding:0 28px 30px"><a href="${escape(url.toString())}" style="display:inline-block;padding:13px 20px;border-radius:10px;background:#a6c5ff;color:#0a1324;font:700 14px Arial,Helvetica,sans-serif;text-decoration:none">${escape(link.label)} &rarr;</a></td></tr>`;
  } catch { return ''; }
}

/** Inline styles and tables preserve the dashboard palette in common email clients. */
export function renderAlertEmail(input: AlertEmail): string {
  const fields = (input.fields || []).filter(field => field.value.trim()).map(field =>
    `<td valign="top" style="width:50%;padding:0 10px 14px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #253451;border-radius:10px;background:#111e33"><tr><td style="padding:13px 15px"><div style="color:#aebbd3;font:700 11px Arial,Helvetica,sans-serif;letter-spacing:1px;text-transform:uppercase">${escape(field.label)}</div><div style="padding-top:7px;color:${field.accent ? '#ffd817' : '#f3f6ff'};font:700 17px/1.4 Arial,Helvetica,sans-serif;word-break:break-word">${escape(field.value)}</div></td></tr></table></td>`);
  const fieldRows: string[] = [];
  for (let index = 0; index < fields.length; index += 2)
    fieldRows.push(`<tr>${fields[index]}${fields[index + 1] || '<td style="width:50%"></td>'}</tr>`);
  const description = input.description?.trim()
    ? `<p style="margin:12px 0 0;color:#c2cee3;font:15px/1.6 Arial,Helvetica,sans-serif">${escape(input.description)}</p>` : '';
  const detail = input.detail?.trim()
    ? `<tr><td style="padding:0 28px 24px"><div style="border-left:3px solid #a6c5ff;padding:2px 0 2px 15px;color:#c2cee3;font:14px/1.65 Arial,Helvetica,sans-serif;white-space:pre-line">${escape(input.detail)}</div></td></tr>` : '';
  const badge = input.badge?.trim()
    ? `<span style="display:inline-block;margin:0 0 14px;padding:6px 10px;border:1px solid #526b93;border-radius:20px;color:#a6c5ff;font:700 11px Arial,Helvetica,sans-serif;letter-spacing:1px">${escape(input.badge)}</span><br>` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(input.title)}</title></head><body style="margin:0;padding:0;background:#07101e;color:#f3f6ff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#07101e"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;border:1px solid #253451;border-radius:18px;background:#0a1324"><tr><td style="height:3px;background:#ffd817;font-size:1px;line-height:3px">&nbsp;</td></tr><tr><td style="padding:28px 28px 16px"><div style="color:#a6c5ff;font:800 11px Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase">MANDATO PRIME &nbsp;/&nbsp; ${input.account ? 'SEGURANÇA DA CONTA' : 'ALERTAS'}</div><div style="margin-top:20px;color:#a6c5ff;font:800 12px Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase">${escape(input.category)}</div><h1 style="margin:9px 0 0;color:#f3f6ff;font:800 27px/1.25 Arial,Helvetica,sans-serif">${escape(input.title)}</h1>${description}</td></tr><tr><td style="padding:0 28px 12px">${badge}${fieldRows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${fieldRows.join('')}</table>` : ''}</td></tr>${detail}${safeLink(input.link)}<tr><td style="border-top:1px solid #253451;padding:19px 28px 24px;color:#aebbd3;font:12px/1.6 Arial,Helvetica,sans-serif">${input.footer ? escape(input.footer) : input.test ? 'Mensagem de teste. Os dados exibidos são exemplos fixos e não representam uma movimentação real.' : 'Acompanhe os dados e a evidência completa no painel. A informação da fonte pode receber atualizações.'}<br><span style="color:#a6c5ff">Mandato Prime${input.account ? '' : ' · Painel de alertas'}</span></td></tr></table></td></tr></table></body></html>`;
}
