import {test,expect} from '@playwright/test';
import {persona} from './support/persona';
const permissions=['legislativo.pesquisa.read','legislativo.pesquisa.analyze','legislativo.proposicoes.read','legislativo.minutas.write'];
const destinations=['legislative.research','legislative.production','legislative.drafts'];
const now='2026-12-17T12:00:00Z';
function service() {
  let analyzed=false;
  const source={id:'research-transfer',topic:'Saúde regional',checkedAt:now,limits:'Recorte sintético',rows:[
    {id:'camara-123',source:'Câmara',kind:'projeto',title:'PL 123/2026',summary:'Saúde regional',status:'Em comissão',url:'https://www.camara.leg.br/propostas-legislativas/123'},
    {id:'senado-456',source:'Senado',kind:'projeto',title:'PL 456/2026',summary:'Saúde regional',status:'Em comissão',url:'https://legis.senado.leg.br/dadosabertos/processo?idProcesso=456'},
  ],sources:[{source:'Câmara',status:'ok',message:'Recorte consultado'}]};
  const analysis={analyzedAt:now,evidenceCount:2,ideas:[{title:'Incentivo para rede regional',gap:'Hipótese de lacuna a conferir',proposal:'Preparar proposta para integração da rede regional.',differences:'Conferir sobreposição com projetos existentes.',review:'Revisar competência e impacto orçamentário.',evidenceIds:['camara-123','senado-456']}]};
  return (name:string,data:any) => {
    if(name==='mandatoLegislativeResearch') {
      if(data.researchAction==='officialSources') return {result:{details:[{id:'camara',label:'Câmara'},{id:'senado',label:'Senado'}]}};
      if(data.researchAction==='propositionDetail') return {result:{proposition:{id:data.id,house:data.house,title:'PL 456/2026',summary:'Saúde regional',authors:[],url:source.rows[1].url},checkedAt:now,movements:[],evidence:[],status:'ok',warnings:[]}};
      if(data.action==='history') return {result:{history:[{id:source.id,topic:source.topic,checkedAt:now,analyzed}]}};
      if(data.action==='analyze') analyzed=true;
      return {result:{...source,...(analyzed?{analysis}:{})}};
    }
    if(name==='mandatoLegislative') {
      if(data.action==='listDrafts') return {result:{items:[],nextAfterId:null}};
      if(data.action==='getInterest') return {result:{interested:false,revision:0}};
      if(data.action==='listInterests') return {result:{items:[],nextAfterId:null}};
      if(data.action==='saveDraft') return {result:{resourceId:data.draftId,status:'completed',revision:1}};
    }
  };
}
for(const mobile of [false,true]) test('análise leva referências para minuta e tramitação '+(mobile?'mobile':'desktop'),async({page})=>{
  await page.setViewportSize(mobile?{width:390,height:844}:{width:1366,height:900});
  await page.addInitScript(theme=>localStorage.setItem('mp-theme',theme),mobile?'dark':'light');
  const fixture=await persona(page,permissions,destinations,false,service());
  await fixture.login('/pesquisa-legislativa');
  await page.getByRole('button',{name:/^Saúde regional/}).click();
  await expect(page.getByRole('link',{name:'Levar referências para Minuta',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Ver tramitação',exact:true})).toHaveCount(2);
  await page.getByRole('button',{name:'Ver tramitação',exact:true}).nth(1).click();
  await expect(page.getByRole('dialog',{name:'Tramitação da proposição'})).toBeVisible();
  expect(fixture.calls.some(call=>call.data.researchAction==='propositionDetail' && call.data.id==='456' && call.data.house==='senado')).toBe(true);
  await expect(page.getByRole('link',{name:'Abrir proposição oficial',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Fechar tramitação'}).click();
  await page.goto('/pesquisa-legislativa');
  await page.getByRole('button',{name:/^Saúde regional/}).click();
  await page.getByRole('button',{name:'Analisar e sugerir ideias com IA',exact:true}).click();
  const transfer=page.getByRole('link',{name:'Levar referências para Minuta',exact:true});
  await expect(transfer).toBeVisible();
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:"/tmp/research-to-draft-"+(mobile?"mobile":"desktop")+".png",fullPage:true});
  await transfer.click();
  await expect(page).toHaveURL(/cadastro-proposicao\?pesquisa=research-transfer/);
  await expect(page.getByLabel('Título',{exact:true})).toHaveValue('Minuta — Saúde regional');
  const body=page.getByLabel('Texto da minuta',{exact:true});
  await expect(body).toHaveValue(/Preparar proposta para integração/);
  await expect(body).toHaveValue(/https:\/\/www.camara.leg.br\/propostas-legislativas\/123/);
  await expect(body).toHaveValue(/idProcesso=456/);
  await expect(page.getByRole('combobox',{name:'Etapa interna',exact:true})).toHaveValue('draft');
  await expect(page.getByRole('checkbox',{name:'Registrar referência da apresentação oficial'})).not.toBeChecked();
  expect(fixture.calls.filter(call=>call.data.action==='saveDraft')).toHaveLength(0);
  await page.getByRole('button',{name:'Salvar minuta',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Minuta interna salva.'})).toContainText('Versão 1.');
  const saved=fixture.calls.find(call=>call.data.action==='saveDraft')!.data;
  expect(saved.status).toBe('draft'); expect(saved.officialReference).toBeNull();
  expect(saved.body).toContain('research-transfer');
  expect(saved.researchId).toBe('research-transfer');
  expect(saved.evidenceIds).toEqual(['camara-123','senado-456']);
  await expect(page.getByRole('region',{name:'Referências conservadas da Pesquisa Legislativa'})).toContainText('PL 123/2026');
});

test('perfil sem gravação de minutas não recebe atalho mesmo com análise salva',async({page})=>{
  const respond=service();
  respond('mandatoLegislativeResearch',{action:'analyze'});
  const fixture=await persona(page,permissions.filter(id=>id!=='legislativo.minutas.write'),destinations,false,respond);
  await fixture.login('/pesquisa-legislativa');
  await page.getByRole('button',{name:/^Saúde regional/}).click();
  await expect(page.getByText('Preparar proposta para integração da rede regional.',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Levar referências para Minuta',exact:true})).toHaveCount(0);
});

test('pesquisa não autorizada na URL não preenche a minuta',async({page})=>{
  const fixture=await persona(page,permissions,destinations,false,(name,data)=>{
    if(name==='mandatoLegislativeResearch' && data.action==='get') return {error:{status:'PERMISSION_DENIED',message:'Pesquisa não autorizada neste gabinete.'}};
  });
  await fixture.login('/cadastro-proposicao?pesquisa=outro-gabinete');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Texto da minuta',{exact:true})).toHaveValue('');
  expect(fixture.calls.filter(call=>call.data.action==='saveDraft')).toHaveLength(0);
});
