import assert from 'node:assert/strict';
import test from 'node:test';
import { officialEventHeading, officialEventText } from '../lib/mandate-agenda-display.mjs';

test('resume o título oficial marcado e preserva o texto completo', () => {
  const text = officialEventText('Sessão de debate\r\n<p>Participantes&nbsp;convidados:</p><p><strong>Ana &amp; Bruno</strong></p>');
  assert.equal(officialEventHeading(text), 'Sessão de debate');
  assert.equal(text, 'Sessão de debate\nParticipantes convidados:\nAna & Bruno');
});

test('distingue título ausente e limita apenas o cabeçalho', () => {
  assert.equal(officialEventHeading(officialEventText(null)), 'Título não informado pela fonte');
  assert.equal(officialEventHeading(officialEventText('<p> </p>')), 'Título não informado pela fonte');
  const longTitle = 'A'.repeat(230);
  assert.equal(officialEventText(longTitle), longTitle);
  assert.equal(officialEventHeading(longTitle), `${'A'.repeat(197)}…`);
});
