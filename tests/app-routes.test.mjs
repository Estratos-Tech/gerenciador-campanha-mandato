import test from 'node:test';
import assert from 'node:assert/strict';
import {dataScopesForSection,isPublicAppPath,sectionFromPath,sectionRoutes} from '../lib/app-routes.ts';

test('resolve rotas declaradas, barra final e subrotas de estratégia',()=>{
  assert.equal(sectionFromPath(sectionRoutes.Emendas),'Emendas');
  assert.equal(sectionFromPath('/emendas/'),'Emendas');
  assert.equal(sectionFromPath('/estrategias/plano-2026'),'Estratégias');
  assert.equal(sectionFromPath('/rota-inexistente'),null);
});

test('notas taquigráficas têm rota privada e não abrem listeners operacionais',()=>{
  assert.equal(sectionRoutes['Notas taquigráficas'],'/notas-taquigraficas');
  for (const path of ['/notas-taquigraficas','/notas-taquigraficas/']) {
    const section=sectionFromPath(path);
    assert.equal(section,'Notas taquigráficas');
    assert.equal(isPublicAppPath(path),false);
    const scopes=dataScopesForSection(section);
    assert.ok(Object.keys(scopes).length>0);
    for (const [scope,enabled] of Object.entries(scopes)) {
      assert.equal(enabled,false,`${scope} não deve ser assinado para notas taquigráficas`);
    }
  }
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
