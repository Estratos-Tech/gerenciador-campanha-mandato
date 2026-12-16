const test = require('node:test');
const assert = require('node:assert/strict');
const { renderAlertEmail } = require('../lib/alert-email-template');

test('amendment email follows the dashboard palette and shows fixed change details', () => {
  const html = renderAlertEmail({
    category: 'Inteligência pública · Emendas', title: 'Emenda 202699990001', description: 'Valor pago alterado',
    badge: 'TESTE DE ENTREGA', fields: [
      { label: 'Antes', value: 'R$ 20.000,00' }, { label: 'Depois', value: 'R$ 60.000,00', accent: true },
    ], test: true,
  });
  for (const expected of ['#0a1324', '#a6c5ff', '#ffd817', 'Emenda 202699990001', 'Valor pago alterado',
    'R$ 20.000,00', 'R$ 60.000,00', 'exemplos fixos']) assert.ok(html.includes(expected), expected);
  assert.ok(html.includes('<table role="presentation"'));
});

test('email escapes external text and omits unsafe source links', () => {
  const html = renderAlertEmail({ category: 'Notícia', title: '<script>alert(1)</script>',
    detail: 'Fonte <desconhecida>', link: { label: 'Abrir', url: 'javascript:alert(1)' },
    fields: [{ label: 'Fonte', value: 'Portal & dados' }],
  });
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('Portal &amp; dados'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(renderAlertEmail({ category: 'Notícia', title: 'Publicação', link: {
    label: 'Abrir', url: 'https://example.gov.br/noticia?x=1&y=2',
  } }).includes('href="https://example.gov.br/noticia?x=1&amp;y=2"'));
});

test('convite e confirmação usam o layout existente e escapam conteúdo sem rodapé de alertas',()=>{
 const {renderInvitationEmail,renderAccountConfirmationEmail}=require('../lib/account-email-templates');
 const invitation=renderInvitationEmail('https://example.invalid/ativar-mandato#convite=synthetic','owner@example.invalid','<Gabinete>');
 const confirmation=renderAccountConfirmationEmail('https://example.invalid/__/auth/action?mode=verifyEmail&code=synthetic','<script>@example.invalid');
 for(const html of [invitation,confirmation]){assert.ok(html.includes('#ffd817'));assert.ok(html.includes('SEGURANÇA DA CONTA'));assert.ok(!html.includes('Painel de alertas'));assert.ok(!html.includes('<script>'));}
 assert.ok(invitation.includes('&lt;Gabinete&gt;'));assert.ok(confirmation.includes('Confirmar meu e-mail'));
});
