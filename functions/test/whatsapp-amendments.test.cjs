const {test}=require('node:test');const assert=require('node:assert/strict');
const {amendmentQuestion,amendmentOverview}=require('../lib/whatsapp-amendments');
test('emendas sem ano consultam geral, seguimentos preservam tipo e ano',()=>{
 let q=amendmentQuestion('Como estão as emendas?',{module:'resultados',year:2026});assert.deepEqual(q,{module:'emendas'});
 q=amendmentQuestion('Individuais',q);assert.deepEqual(q,{module:'emendas',rp:'RP6'});
 q=amendmentQuestion('De 2023',q);assert.deepEqual(q,{module:'emendas',rp:'RP6',year:2023});
 assert.deepEqual(amendmentQuestion('Todas emendas individuais de 2024',q),{module:'emendas',rp:'RP6',year:2024});
 assert.equal(amendmentQuestion('Emendas de outro cliente',q),null);
});
test('geral inclui todos exercícios, deduplica fontes e expõe fonte indisponível',()=>{
 const data={records:[{source:'SIOP',year:2024,status:'ok',records:[{amendment:'202443600001',rp:'RP6'}]},{source:'Transparência',year:2024,status:'ok',records:[{amendment:'202443600001',rp:'RP6'}]},{source:'SIOP',year:2025,status:'ok',records:[{amendment:'202543600001',rp:'RP6'}]},{source:'SIOP',year:2023,status:'error',records:[{amendment:'202343600001',rp:'RP6'}]}]};
 const result=amendmentOverview(data,{module:'emendas'});assert.match(result,/2024: 1 emendas/);assert.match(result,/2025: 1 emendas/);assert.match(result,/Fontes com falha: SIOP \(2023\)/);
 const failed=amendmentOverview(data,{module:'emendas',year:2023});assert.match(failed,/Isso não significa que não existam/);assert.doesNotMatch(failed,/2024:|2025:/);
});
