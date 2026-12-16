const {test} = require('node:test');
const assert = require('node:assert/strict');
const {initializeApp} = require('firebase-admin/app');
initializeApp({projectId:'demo-legislative-author'});
const {researchTopic} = require('../lib/legislative-research');

test('autor digitado filtra Câmara na fonte e Senado pelo campo oficial de autoria', async () => {
  const original = global.fetch;
  const urls = [];
  global.fetch = async value => {
    const url = new URL(String(value));
    urls.push(url);
    if (url.hostname === 'dadosabertos.camara.leg.br') return new Response(JSON.stringify({dados:[
      {id:1,siglaTipo:'PL',numero:1,ano:2026,ementa:'Saúde escolar'},
    ],links:[]}));
    if (url.pathname.endsWith('/processo')) return new Response(JSON.stringify([
      {id:2,identificacao:'PL 2/2026',ementa:'Saúde escolar',autoria:'João Ávila'},
      {id:4,identificacao:'PL 4/2026',ementa:'Saúde escolar',autoria:'João Ávila ' + 'e outros autores '.repeat(100)},
      {id:3,identificacao:'PL 3/2026',ementa:'Saúde escolar',autoria:'Outra pessoa'},
    ]));
    throw Error('URL oficial inesperada');
  };
  try {
    const result = await researchTopic('saúde',' joao avila ');
    assert.equal(urls.find(url => url.hostname === 'dadosabertos.camara.leg.br').searchParams.get('autor'),'"joao avila"');
    assert.equal(result.author,'joao avila');
    assert.deepEqual(result.rows.map(row => row.id),['camara-1','senado-2','senado-4']);
    assert.equal(result.rows[1].author,'João Ávila');
    assert.equal(result.rows[2].author.length,500);
    assert.equal(result.sources[1].status,'ok');
    urls.length = 0;
    const byAuthor = await researchTopic(undefined,'João Ávila');
    const cameraUrl = urls.find(url => url.hostname === 'dadosabertos.camara.leg.br');
    const senateUrl = urls.find(url => url.pathname.endsWith('/processo'));
    assert.equal(cameraUrl.searchParams.has('keywords'),false);
    assert.equal(cameraUrl.searchParams.get('autor'),'"João Ávila"');
    assert.equal(senateUrl.searchParams.has('termo'),false);
    assert.equal(senateUrl.searchParams.get('autor'),'João Ávila');
    assert.equal(byAuthor.topic,'');
    assert.deepEqual(byAuthor.rows.map(row => row.id),['camara-1','senado-2','senado-4']);
  } finally { global.fetch = original; }
});
