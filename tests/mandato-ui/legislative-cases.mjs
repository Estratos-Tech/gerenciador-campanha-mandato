import assert from "node:assert/strict";
import {matrix,button,field,contains,centerDialog,assertNoOverflow} from "./actions.mjs";
const ready=async page=>page.getByRole('article',{name:'PL 1/2026',exact:true}).waitFor();
export function registerLegislativeCases(add){
 for(const variant of matrix)add({...variant,name:`legislative/flow/${variant.name}`,fixture:'legislative',tags:['legislative']},async({page,goto,shot})=>{
  await goto();await ready(page);await button(page,variant.theme).click();
  await contains(page.locator('.mp-leg-coverage'),'20 registros carregados');await contains(page.locator('.mp-leg-coverage'),'Cobertura parcial');
  await assertNoOverflow(page);await shot('production');
  await button(page,'Ver detalhes de PL 1/2026').click();await page.getByRole('dialog').waitFor();await centerDialog(page);
  await contains(page.getByRole('dialog'),'Órgão/comissão');await contains(page.getByRole('dialog'),'Não informado');
  assert.ok((await page.getByRole('dialog').getByRole('link',{name:'Abrir proposição na fonte oficial'}).getAttribute('href')).includes('camara.leg.br'));
  await button(page,'Fechar proposição').click();await page.getByRole('dialog').waitFor({state:'detached'});
  await button(page,'Próxima página legislativa').click();await contains(page.locator('.mp-leg-coverage'),'página 2');
  await contains(page.getByRole('navigation',{name:'Páginas da produção legislativa'}),'3 exibidos');
  await button(page,'Página legislativa anterior').click();await ready(page);
  await field(page,'Código da comissão').fill('100');await field(page,'Código da fase').fill('10');
  await contains(page.getByRole('form',{name:'Filtros da produção legislativa'}),'ainda não aplicados');
  await button(page,'Aplicar filtros').click();await contains(page.locator('.mp-leg-coverage'),'5 correspondem aos filtros');
  assert.ok(page.url().includes('commission=100'));await page.reload();await contains(page.locator('.mp-leg-coverage'),'5 correspondem aos filtros');
  await field(page,'Vínculo parlamentar').selectOption('rapporteur');await button(page,'Aplicar filtros').click();
  await page.getByRole('heading',{name:'Relatoria da Câmara indisponível',exact:true}).waitFor();
  assert.equal(await page.locator('.mp-leg-card').count(),0);
  await field(page,'Módulo').selectOption('budget');await button(page,'Ver memória de Dotação').waitFor();
  await field(page,'Módulo').selectOption('legislative');await ready(page);
  await assertNoOverflow(page);
 });
 for(const scenario of ['read-error','AUTH_REQUIRED','ACTION_FORBIDDEN','POLICY_UNAVAILABLE','malformed','wrong-identity','bad-url','aborted'])add({name:`legislative/error/${scenario}`,fixture:'legislative',tags:['legislative']},async({page,goto})=>{
  await goto({scenario});await page.getByRole('alert').waitFor();assert.equal(await page.locator('.mp-leg-card').count(),0);
 });
 add({name:'legislative/senate-relation-and-dates',fixture:'legislative',tags:['legislative']},async({page,goto,shot})=>{
  await goto({house:'senado'});await ready(page);await field(page,'Vínculo parlamentar').selectOption('rapporteur');await button(page,'Aplicar filtros').click();
  await contains(page.getByRole('article',{name:'PL 1/2026',exact:true}),'Vínculo encerrado na fonte');
  await button(page,'Ver detalhes de PL 1/2026').click();await page.getByRole('dialog').waitFor();
  await contains(page.getByRole('dialog'),'01/02/2026');await contains(page.getByRole('dialog'),'01/10/2026');await shot('senate-detail');
  await button(page,'Fechar proposição').click();await page.getByRole('dialog').waitFor({state:'detached'});
  await field(page,'Código da fase').fill('APROVADA');await button(page,'Aplicar filtros').click();await contains(page.locator('.mp-leg-coverage'),'Filtros da consulta do Senado');
 });
 for(const scenario of ['empty','stale','literal-text','complete','no-grant'])add({name:`legislative/state/${scenario}`,fixture:'legislative',tags:['legislative']},async({page,goto})=>{
  await goto({scenario});
  if(scenario==='no-grant'){await page.getByRole('heading',{name:'Produção legislativa protegida',exact:true}).waitFor();return;}
  if(scenario==='empty'){await page.getByRole('heading',{name:'Nenhum resultado nesta página',exact:true}).waitFor();await contains(page.locator('main'),'não confirma inexistência global');return;}
  await ready(page);
  if(scenario==='stale')await contains(page.locator('.mp-leg-coverage'),'A fonte falhou');
  if(scenario==='complete')await contains(page.locator('.mp-leg-coverage'),'Página confirmada');
  if(scenario==='literal-text'){await contains(page.locator('.mp-leg-card').first(),'<script>');assert.equal(await page.evaluate(()=>window.syntheticInjection),undefined);}
 });
 add({name:'legislative/query-validation-and-scope-race',fixture:'legislative',tags:['legislative']},async({page,goto})=>{
  await goto({scenario:'year-race'});
  await field(page,'Exercício legislativo').selectOption('2025');await button(page,'Aplicar filtros').click();
  await page.getByRole('article',{name:'PL 1/2025',exact:true}).waitFor();await page.waitForTimeout(900);assert.equal(await page.getByRole('article',{name:'PL 1/2026',exact:true}).count(),0);
  await button(page,'Trocar autoria C06').click();await page.getByRole('article',{name:'PL 1/2025',exact:true}).waitFor();
  await button(page,'Revogar leitura C06').click();await page.getByRole('heading',{name:'Produção legislativa protegida',exact:true}).waitFor();assert.equal(await page.locator('.mp-leg-card').count(),0);
  await goto({year:'1980'});await page.getByRole('alert').waitFor();assert.equal(await page.locator('.mp-leg-card').count(),0);
  await goto();await ready(page);await field(page,'Código da comissão').fill('invalid');await button(page,'Aplicar filtros').click();await page.getByRole('alert').waitFor();assert.ok(!page.url().includes('commission=invalid'));
 });
 add({name:'legislative/cooldown',fixture:'legislative',tags:['legislative']},async({page,goto})=>{
  await goto({scenario:'rate-limited'});await page.getByRole('alert').waitFor();assert.equal(await button(page,'Tentar consulta novamente').isDisabled(),true);
  await page.waitForTimeout(10200);await button(page,'Tentar consulta novamente').click();await ready(page);
 });
}
