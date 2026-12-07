// Synthetic inputs projected by the same backend aggregators as unifiedSearch.
const {writeFileSync}=require('node:fs');
const {projectMandatoBudgetSummary}=require('../../functions/lib/mandato-budget-summary');
const metric=(amount,coverage='confirmed')=>({amount,coverage,included:[],excluded:[],formula:'synthetic'});
const projection=(year,kind)=>{
  const rows=Array.from({length:kind==='empty'?0:25},(_,i)=>{
    const amendment=`${year}9001${String(i+1).padStart(4,'0')}`,band=i%5;
    const values={budget:band===4?-100:500000,indications:400000,committed:band===3?0:band===4?-50:100000,paid:band===1?200000:band===0?25000:band===4?-10:0};
    if(kind==='over100'){values.committed=100000;values.paid=150000;}
    if(kind==='negative')values.budget=-100;
    const metrics=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,metric(value)]));
    metrics.paidInYear=metric(values.paid);metrics.remainsPaid=metric(0);
    if(band===0)metrics.proposals=metric(null,'conflict');
    if(kind==='partial'&&i===0)metrics.paid=metric(null,'unavailable');
    const uf=i%2?'RO':'AC';
    const territorial=Object.fromEntries(['indications','committed','paid','withoutCommitment'].map(key=>[key,{amount:key==='paid'?1000:5000,coverage:'partial',unlocated:1,conflicts:0}]));
    return {amendment,financial:{amendment,metrics},rows:[{amendment,year,source:'siop',budgetUnit:'36201'}],stateFinancials:[{version:1,uf,ufOnlyRecords:0,metrics:territorial}],municipalBudgetParcels:[{uf,municipality:`Município de exemplo ${i+1}`,metrics:Object.fromEntries(Object.entries(territorial).map(([key,m])=>[key,{knownAmount:m.amount,coverage:m.coverage,unlocated:m.unlocated,conflicts:0}]))}]};
  });
  return projectMandatoBudgetSummary({year,authorCode:'9001'},rows,kind!=='partial'&&kind!=='empty');
};
const output={};for(const year of [2026,2025])for(const kind of ['complete','partial','empty','over100','negative'])output[`${year}:${kind}`]=projection(year,kind);
writeFileSync(require('node:path').join(__dirname,'../fixtures/mandato-budget-data.json'),JSON.stringify(output));

const {projectHousePosition,unavailableHousePosition}=require('../../functions/lib/amendments-house-position');
const {createHash}=require('node:crypto');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const house={};
for(const variant of ['complete','zero','over100','tie']){
  const deputies=Array.from({length:500},(_,i)=>({name:`Parlamentar sintético ${i}`,state:i<8?'RO':'SP'}));
  const authors=deputies.map((d,i)=>({code:i===0?'9001':String(1000+i),name:d.name,paid:variant==='tie'?1000000:i===0?(variant==='zero'?0:variant==='over100'?12000000:2000000):i*25000,committed:i===0?(variant==='zero'?0:variant==='over100'?13000000:5000000):i*25000}));
  const projected=projectHousePosition({year:2026,executionYear:2026,authorCode:'9001',quota:10000000,authors,deputies,senateNames:new Set(),sourcePublishedAt:'2026-11-24T00:00:00Z'});
  house[variant]={...projected,checkedAt:'2026-11-24T15:00:00Z',quotaGeneratedAt:'2026-11-23T14:00:00Z',provenance:{archive:{url:'https://dadosabertos-download.cgu.gov.br/PortalDaTransparencia/saida/emendas-parlamentares/EmendasParlamentares.zip',etag:'synthetic-etag',memberHash:hash(authors)},chamber:{urls:['https://dadosabertos.camara.leg.br/api/v2/deputados?pagina=1&itens=100'],checkedAt:'2026-11-24T14:30:00Z',sha256:hash(deputies)}}};
}
house.historical={...unavailableHousePosition(2025,2026,'Comparação histórica indisponível.'),checkedAt:'2026-11-24T15:00:00Z',quotaGeneratedAt:null};
house.unavailable={...unavailableHousePosition(2026,2026,'Cota ou universo sem confirmação.'),checkedAt:'2026-11-24T15:00:00Z',quotaGeneratedAt:null};
writeFileSync(require('node:path').join(__dirname,'../fixtures/mandato-house-data.json'),JSON.stringify(house));
