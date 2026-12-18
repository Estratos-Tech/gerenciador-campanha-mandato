import {expect, test} from '@playwright/test';
import {persona} from './support/persona';
const permissions=['legislativo.pesquisa.read','legislativo.pesquisa.analyze','legislativo.proposicoes.read','legislativo.minutas.write','legislativo.monitores.manage'];
const destinations=['legislative.research','legislative.production','legislative.drafts','legislative.monitors','office.team'];
const result={id:'saved-figma-test',topic:'Santas Casas e custeio SUS',checkedAt:'2026-12-17T11:32:00Z',sourceIds:['camara','senado'],start:'2026-12-11',end:'2026-12-17',limits:'Dados sintéticos de teste. Revisão jurídica necessária.',sources:[{source:'Câmara',status:'ok',message:'Recorte consultado',url:'https://www.camara.leg.br/'},{source:'Senado',status:'partial',message:'Cobertura parcial',url:'https://www.senado.leg.br/'}],rows:[
{date:'2026-11-18',organ:'CSSF',id:'camara-418',source:'Câmara',sourceId:'camara',kind:'projeto',title:'PL 418/2026',summary:'Transparência em filas regionais de especialidades médicas e Santas Casas.',status:'Aguardando parecer do relator',url:'https://www.camara.leg.br/propostas-legislativas/418'},
{id:'senado-512',source:'Senado',sourceId:'senado',kind:'projeto',title:'PL 512/2026',summary:'Linha emergencial de crédito para hospitais filantrópicos e custeio SUS.',status:'Em comissão',url:'https://www.senado.leg.br/materia/512'},
{id:'norma-3912',source:'Legislação federal',kind:'norma',title:'Lei referenciada na pesquisa',summary:'Critérios de incentivo financeiro para hospitais filantrópicos.',status:'Conferir vigência na fonte',url:'https://www.planalto.gov.br/'}]};
const analysis={analyzedAt:'2026-12-17T11:35:00Z',evidenceCount:3,ideas:[{title:'Ideia preliminar',gap:'Hipótese a conferir',proposal:'Avaliar complementaridade entre os incentivos e as metas de atendimento regional.',differences:'Conferir o inteiro teor dos documentos.',review:'Conferir impacto orçamentário e competência legislativa antes de elaborar a minuta.',evidenceIds:['camara-418','norma-3912']}]};
function respond(name:string,data:any){
 if(name!=='mandatoLegislativeResearch')return;
 if(data.researchAction==='officialSources')return {result:{details:[{id:'camara',label:'Câmara dos Deputados'},{id:'senado',label:'Senado Federal'}]}};
 if(data.action==='history')return {result:{history:[{id:result.id,topic:result.topic,checkedAt:result.checkedAt,analyzed:true}]}};
 if(data.action==='get'||data.action==='search')return {result};
 if(data.action==='analyze')return {result:{...result,analysis}};
}
for(const width of [1280,390])test(`Figma: composição, assets e ações em ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 const p=await persona(page,permissions,destinations,false,respond);
 await p.login('/pesquisa-legislativa');
 // Optional verification against the running dev image with its public Auth key.
 const publicKey=process.env.PRIME_E2E_FIREBASE_API_KEY;
 if(publicKey){await page.evaluate(key=>{const user=JSON.parse(localStorage.getItem('firebase:authUser:fake-key:[DEFAULT]')!);user.apiKey=key;localStorage.setItem(`firebase:authUser:${key}:[DEFAULT]`,JSON.stringify(user));},publicKey);await page.reload();}
 await expect(page.locator('[data-research-design="figma-22-853"]')).toBeVisible();
 await page.getByRole('button',{name:/^Santas Casas e custeio SUS/}).click();
 await expect(page.locator('.research-result-card')).toHaveCount(3);
 await expect(page.locator('.research-result-card').first().locator('time')).toHaveAttribute('dateTime', '2026-11-18');
 await expect(page.locator('.research-result-card').first()).toContainText('Órgão: CSSF');
 await expect(page.getByRole('button', {name: 'Recuperar mais da fonte', exact: false})).toHaveCount(0);
 const assistants = page.getByRole('button', {name: 'Abrir Assistentes Oficiais', exact: true});
 if(width >= 1024) expect(await assistants.evaluate(button => getComputedStyle(button).position)).not.toBe('fixed');
 await page.getByRole('button',{name:'Analisar e sugerir ideias com IA',exact:true}).click();
 await expect(page.getByText(analysis.ideas[0].proposal,{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Criar minuta a partir da pesquisa',exact:true})).toHaveAttribute('href',`/cadastro-proposicao?pesquisa=${result.id}`);
 const monitor=page.getByRole('link',{name:'Criar monitor deste tema',exact:true});
 await expect(monitor).toHaveAttribute('href','/monitoramento-legislativo?'+new URLSearchParams({tema:result.topic}));
 await expect(page.getByRole('link',{name:'Levar referências para Minuta'})).toHaveAttribute('href',`/cadastro-proposicao?pesquisa=${result.id}`);
 const broken=await page.locator('img[src*="/assets/figma/legislative-research/"]').evaluateAll(images=>images.filter((image:any)=>image.getBoundingClientRect().width>0).filter((image:any)=>!image.complete||image.naturalWidth!==18||image.getBoundingClientRect().width!==18||image.getBoundingClientRect().height!==18).map((image:any)=>image.src));
 expect(broken).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(width>=1024){const results=await page.locator('.research-copy-results').boundingBox();const aside=await page.locator('.research-copy-aside').boundingBox();expect(results!.x+results!.width).toBeLessThan(aside!.x);expect(results!.width/aside!.width).toBeGreaterThan(1.8);}
 await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`/tmp/research-figma-${width}.png`,fullPage:true});
 await monitor.click();await expect(page.getByLabel('Tema do monitor',{exact:true})).toHaveValue(result.topic);
 expect(p.calls.some(call=>call.data.action==='saveMonitor')).toBe(false);
});

for(const width of [390,1280,1920])test(`container centralizado e intervalo livre em ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 const fixture=await persona(page,permissions,destinations,false,respond);
 await fixture.login('/pesquisa-legislativa');
 const publicKey=process.env.PRIME_E2E_FIREBASE_API_KEY;
 if(publicKey){await page.evaluate(key=>{const user=JSON.parse(localStorage.getItem('firebase:authUser:fake-key:[DEFAULT]')!);user.apiKey=key;localStorage.setItem(`firebase:authUser:${key}:[DEFAULT]`,JSON.stringify(user));},publicKey);await page.reload();}
 await expect(page.locator('[data-research-design]')).toBeVisible();
 const shell=await page.locator('[data-research-design]').boundingBox();
 const viewport=await page.evaluate(()=>document.documentElement.clientWidth);
 expect(Math.abs(shell!.x-(viewport-shell!.x-shell!.width))).toBeLessThan(1);
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 await page.getByLabel('Data inicial',{exact:true}).fill('1988-10-05');
 await page.getByLabel('Data final',{exact:true}).fill('2026-12-17');
 await page.getByLabel('Tema ou palavra-chave').fill('saúde');
 await page.getByRole('button',{name:'Pesquisar leis e projetos'}).click();
 await expect(page.getByText('Consulta salva no gabinete',{exact:true})).toBeVisible();
 expect(fixture.calls.find(call=>call.data.action==='search')?.data).toMatchObject({start:'1988-10-05',end:'2026-12-17'});
 await page.goto('/producao-legislativa');
 await expect(page.locator('body')).toHaveAttribute('data-design-system','figma-spatial-ui');
 const standard=await page.locator('.mp-shell').boundingBox();
 expect(Math.abs(standard!.x-(viewport-standard!.x-standard!.width))).toBeLessThan(1);
});
