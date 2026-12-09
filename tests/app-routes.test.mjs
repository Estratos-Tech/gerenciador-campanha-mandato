import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {amendmentNavigation,dataScopesForSection,isPublicAppPath,sectionFromPath,sectionRoutes} from '../lib/app-routes.ts';

test('resolve rotas declaradas, barra final e subrotas de estratégia',()=>{
  assert.equal(sectionFromPath(sectionRoutes.Emendas),'Emendas');
  assert.equal(sectionFromPath('/alertas'),'Alertas');
  assert.equal(sectionFromPath('/emendas/'),'Emendas');
  assert.equal(sectionFromPath('/emendas/consulta'),'Emendas');
  assert.equal(sectionFromPath('/emendas/alertas-programas/'),'Emendas');
  assert.equal(sectionFromPath('/emendas/alertas-emendas'),'Emendas');
  assert.equal(sectionFromPath('/emendas/rota-inexistente'),null);
  assert.equal(sectionFromPath('/estrategias/plano-2026'),'Estratégias');
  assert.equal(sectionFromPath('/rota-inexistente'),null);
  assert.equal(sectionFromPath('/emendas/programas/'),'Emendas');
  assert.deepEqual(amendmentNavigation.map(item=>item.path),['/emendas','/emendas/acompanhamento','/emendas/beneficiarios','/emendas/programas']);
});

test('reconhece somente as rotas públicas previstas',()=>{
  assert.equal(isPublicAppPath('/politica-de-privacidade'),true);
  assert.equal(isPublicAppPath('/a/convite-publico'),true);
  assert.equal(isPublicAppPath('/completar/pessoa/token'),true);
  assert.equal(isPublicAppPath('/financeiro'),false);
});

test('carrega listeners apenas para a área ativa',()=>{
  const finance=dataScopesForSection('Financeiro');
  assert.equal(finance.expenses,true);
  assert.equal(finance.financeDetails,true);
  assert.equal(finance.people,false);

  const agenda=dataScopesForSection('Agenda');
  assert.equal(agenda.events,true);
  assert.equal(agenda.expenses,false);

  const groups=dataScopesForSection('Grupos');
  assert.equal(groups.groups,true);
  assert.equal(groups.engagements,true);
  assert.equal(groups.sources,true);
});

test('reinicia o boundary de conteúdo quando a rota muda',()=>{
  const source=readFileSync(new URL('../app/production-page.tsx',import.meta.url),'utf8');
  assert.match(source,/<Suspense key=\{route\} fallback=/);
});

 test('platform pages resolve to the authorized platform section without accepting unknown routes', () => {
  for (const path of ['/administracao-plataforma', '/administracao-plataforma/gabinetes', '/administracao-plataforma/planos', '/administracao-plataforma/faturamento', '/administracao-plataforma/suporte']) {
    assert.equal(sectionFromPath(path), 'Administração da plataforma');
    assert.equal(sectionFromPath(path + '/'), 'Administração da plataforma');
  }
  assert.equal(sectionFromPath('/administracao-plataforma/desconhecida'), null);
  assert.equal(sectionFromPath('/administracao-plataforma-outro'), null);
});
