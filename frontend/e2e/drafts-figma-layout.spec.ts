import {test, expect} from '@playwright/test';
import {persona} from './support/persona';

const permissions = ['legislativo.proposicoes.read', 'legislativo.minutas.write', 'legislativo.pesquisa.read'];
const destinations = ['legislative.drafts', 'legislative.research'];
const researchId = 'draft-research';
const original = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Incentivo Fiscal para Modernização de Santas Casas',
  body: 'Art. 1º Texto sintético para validação do editor.', status: 'review', revision: 4,
  updatedAt: '2026-12-17T11:15:00Z', researchId, evidenceIds: ['camara-418'],
  officialReference: {house: 'camara', id: '418'},
};
for (const width of [1280, 390]) test(`minuta Figma: editor, referência e paginação em ${width}px`, async ({page}) => {
  await page.setViewportSize({width, height: 1048});
  await page.addInitScript(theme => localStorage.setItem('mp-theme', theme), width === 390 ? 'dark' : 'light');
  let saved = {...original};
  const drafts = [original, ...[2,3,4].map(n => ({...original, id: `00000000-0000-4000-8000-00000000000${n}`, title: `Minuta sintética ${n}`, researchId: null, evidenceIds: [], officialReference: null}))];
  const fixture = await persona(page, permissions, destinations, false, (name, data) => {
    if (name === 'mandatoLegislativeResearch' && data.action === 'get') return {result: {id: researchId, topic: 'Saúde', rows: [{id:'camara-418', title:'PL 418/2026',source:'Câmara',url:'https://www.camara.leg.br/propostas-legislativas/418'}]}};
    if (name !== 'mandatoLegislative') return;
    if (data.action === 'listDrafts') return {result: {items: (data.afterId ? drafts.slice(3) : drafts.slice(0, data.limit)).map(item => item.id === saved.id ? saved : item), nextAfterId: data.afterId ? null : drafts[2].id}};
    if (data.action === 'getDraft') return {result: data.draftId === saved.id ? saved : drafts.find(item => item.id === data.draftId)};
    if (data.action === 'saveDraft') {
      saved = {...saved, ...data, revision:data.expectedRevision+1, updatedAt:'2026-12-17T13:00:00Z'};
      return {result: {status:'completed',resourceId:data.draftId,revision:saved.revision}};
    }
  });
  await fixture.login('/cadastro-proposicao');
  const list = page.getByRole('region', {name:'Minutas do gabinete'});
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', {name: /Incentivo Fiscal para Modernização/}).click();
  await expect(page.getByLabel('Título', {exact:true})).toHaveValue(original.title);
  await expect(page.getByRole('region', {name:'Referências conservadas da Pesquisa Legislativa'})).toContainText('PL 418/2026');
  await expect(page.getByRole('link', {name:'Conferir na fonte oficial'})).toHaveAttribute('href','https://www.camara.leg.br/propostas-legislativas/418');
  await page.getByLabel('ID oficial da proposição', {exact:true}).fill('419');
  await expect(page.getByRole('checkbox', {name:'Conferi a referência oficial que corresponde a esta minuta.'})).not.toBeChecked();
  await page.getByRole('checkbox', {name:'Conferi a referência oficial que corresponde a esta minuta.'}).check();
  await page.getByRole('button', {name:'Salvar minuta',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Minuta interna salva.'})).toContainText('Versão 5.');
  const command = fixture.calls.find(call => call.data.action === 'saveDraft')!.data;
  expect(command).toMatchObject({expectedRevision:4,researchId,evidenceIds:['camara-418'],officialReference:{house:'camara',id:'419',confirmed:true}});
  expect(command).not.toHaveProperty('tenantId');
  await expect(page.locator('[data-draft-design] time')).toHaveAttribute('dateTime','2026-12-17T13:00:00Z');
  await expect(page.getByLabel('Título',{exact:true})).toHaveCSS('font-family', /Inter/);
  await expect(page.locator('[data-draft-design] h1')).toHaveCSS('font-family', /Jakarta/);
  const images = await page.locator('img:visible').evaluateAll(nodes => nodes.map(n => n as HTMLImageElement).filter(n => !n.complete || !n.naturalWidth || n.getBoundingClientRect().width <= 0).map(n => n.src));
  expect(images).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (width >= 1024) {
    const editor = await page.getByRole('region',{name:'Editor da minuta'}).boundingBox();
    const cards = await list.boundingBox();
    expect(editor!.x).toBeGreaterThan(cards!.x + cards!.width);
    expect(editor!.width/cards!.width).toBeGreaterThan(1.9);
  }
  await page.evaluate(() => scrollTo(0,0));
  await page.screenshot({path:`/home/eu/Documents/Codex/2026-12-17/incl/work/minuta-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Próxima',exact:true}).click();
  await expect(list).toContainText('Minuta sintética 4');
  expect(fixture.calls.filter(call => call.data.action === 'listDrafts').at(-1)!.data).toMatchObject({limit:3,afterId:drafts[2].id});
  await page.getByRole('button',{name:'Anterior',exact:true}).click();
  await expect(list).toContainText(original.title);
  await page.getByRole('button',{name:'Nova minuta',exact:true}).last().click();
  await expect(page.getByLabel('Título',{exact:true})).toHaveValue('');
  await expect(page.getByRole('region',{name:'Referências conservadas da Pesquisa Legislativa'})).toHaveCount(0);
});
