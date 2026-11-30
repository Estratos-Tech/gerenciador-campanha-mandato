import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  cacheDir: ".local/amendments-map-test-cache",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const { buildAmendmentMap, parentAmendmentTerritory, matchesAmendmentTerritory, stateByIbgeCode, summarizeMunicipalityIndicators, summarizeMunicipalityIndications } =
  await server.ssrLoadModule("/app/amendments-map-model.ts");

const unified = (amendment, rows) => ({
  amendment,
  essential: { year: 2026 },
  rows: rows.map((row, index) => ({
    id: `${amendment}-${index}`,
    source: "fixture",
    amendment,
    year: 2026,
    detail: "",
    ...row,
  })),
});
test("mapa usa somente município e UF explicitamente publicados e deduplica a emenda", () => {
  const model = buildAmendmentMap([
    unified("202600010001", [
      { detail: "Município: Porto Velho; UF: RO." },
      { detail: "Município: Porto Velho; UF: RO." },
      { municipality: "Ji-Paraná", uf: "RO" },
    ]),
    unified("202600010002", [{ detail: "Município: Ji-Paraná; UF: RO." }]),
    unified("202600010003", [
      { beneficiary: "Manaus", detail: "Nome sem geografia explícita." },
    ]),
  ]);
  assert.equal(model.total, 3);
  assert.equal(model.mapped, 2);
  assert.equal(model.unmapped, 1);
  assert.equal(model.states[0].uf, "RO");
  assert.deepEqual(model.states[0].amendments.sort(), [
    "202600010001",
    "202600010002",
  ]);
  assert.deepEqual(
    model.states[0].municipalities.map((item) => [
      item.name,
      item.amendments.length,
    ]),
    [
      ["Ji-Paraná", 2],
      ["Porto Velho", 1],
    ],
  );
});

test("mapa rejeita UF inválida e não transforma ausência em localização", () => {
  const model = buildAmendmentMap([
    unified("202600010004", [
      { detail: "Município: Cidade inventada; UF: XX." },
      { municipality: "Não informado", uf: "" },
    ]),
  ]);
  assert.equal(model.mapped, 0);
  assert.equal(model.unmapped, 1);
  assert.deepEqual(model.states, []);
  assert.equal(stateByIbgeCode["11"], "RO");
  assert.equal(stateByIbgeCode["53"], "DF");
});

test("grafias equivalentes do mesmo município não duplicam a localidade", () => {
  const model = buildAmendmentMap([
    unified("202600010001", [{ municipality: "Alta Floresta D’Oeste", uf: "RO" }]),
    unified("202600010002", [{ municipality: "ALTA FLORESTA D'OESTE", uf: "RO" }]),
    unified("202600010003", [{ municipality: "ALTA FLORESTA DOESTE", uf: "RO" }]),
  ]);
  assert.equal(model.states[0].municipalities.length, 1);
  assert.equal(model.states[0].municipalities[0].amendments.length, 3);
});

test("totais municipais deduplicam emendas e somam somente indicadores confirmados", () => {
  const confirmed = unified("202600010001", []);
  confirmed.financial = {
    metrics: {
      budget: { amount: 1200, coverage: "confirmed" },
      paid: { amount: 100, coverage: "confirmed" },
    },
  };
  const zero = unified("202600010002", []);
  zero.financial = {
    metrics: {
      budget: { amount: 0, coverage: "confirmed" },
      paid: { amount: 0, coverage: "confirmed" },
    },
  };
  const partial = unified("202600010003", []);
  partial.financial = {
    metrics: {
      budget: { amount: 900, coverage: "partial" },
      paid: { amount: 50, coverage: "partial" },
    },
  };
  const totals = summarizeMunicipalityIndicators(
    ["202600010001", "202600010001", "202600010002", "202600010003"],
    [confirmed, zero, partial],
  );
  assert.deepEqual(totals.budget, { amount: 1200, confirmed: 2, total: 3 });
  assert.deepEqual(totals.paid, { amount: 100, confirmed: 2, total: 3 });
  assert.deepEqual(totals.proposals, {
    amount: null,
    confirmed: 0,
    total: 3,
  });
});


test("seleção territorial exige UF e município da mesma evidência e respeita exercício", () => {
  const rows = [
    unified("202600010001", [{municipality:"São José",uf:"RO"}]),
    unified("202600010002", [{municipality:"Sao Jose",uf:"SC"}]),
    unified("202600010003", [{municipality:"Vilhena",uf:"RO"},{municipality:"São José",uf:"SC"}]),
    unified("202600010004", [{municipality:"São José",uf:"RO",year:2025}]),
    unified("202600010005", [{municipality:"São José",uf:"RO",amendment:"202600019999"}]),
    unified("202600010006", [{beneficiary:"São José",detail:"Nome de entidade sem localidade."}]),
    unified("202600010007", [{detail:"Município: SÃO JOSÉ; UF: RO."}]),
  ];
  const select = (uf,municipality="") => rows.filter(row=>matchesAmendmentTerritory(row,{uf,municipality})).map(row=>row.amendment);
  assert.deepEqual(select("RO","sao jose"), ["202600010001","202600010007"]);
  assert.deepEqual(select("RO"), ["202600010001","202600010003","202600010007"]);
  assert.deepEqual(select("SC","São José"), ["202600010002","202600010003"]);
  assert.deepEqual(select("RO","inexistente"), []);
  assert.equal(select("").length, rows.length);
  assert.deepEqual(rows.filter(row=>row.amendment!=="202600010001").filter(row=>matchesAmendmentTerritory(row,{uf:"RO",municipality:"São José"})).map(row=>row.amendment), ["202600010007"]);
});


test("indicado municipal agrega DTO canônico sem fallback para dotação e preserva cobertura parcial",()=>{
  const first=unified("202600010001",[{municipality:"Porto Velho",uf:"RO"}]);
  first.financial={metrics:{budget:{amount:23000000,coverage:"confirmed"}}};
  first.municipalIndications=[{uf:"RO",municipality:"PORTO VELHO",amount:100,confirmedAmount:100,coverage:"confirmed",unlocatedIndications:0}];
  const second=unified("202600010002",[{municipality:"Porto Velho",uf:"RO"}]);
  second.municipalIndications=[{uf:"RO",municipality:"Porto Velho",amount:50,confirmedAmount:null,coverage:"partial",unlocatedIndications:1}];
  const total=summarizeMunicipalityIndications("RO","Porto Velho",[first.amendment,first.amendment,second.amendment],[first,second]);
  assert.equal(total.amount,150);assert.equal(total.confirmedAmount,100);assert.equal(total.coverage,"partial");assert.equal(total.total,2);
  assert.equal(summarizeMunicipalityIndications("SC","Porto Velho",[first.amendment],[first]).amount,null);
  delete first.municipalIndications;assert.equal(summarizeMunicipalityIndications("RO","Porto Velho",[first.amendment],[first]).amount,null);
});


test("Voltar sobe município para UF e UF para país, sem histórico entre municípios",()=>{
  const a={uf:"RO",municipality:"Cidade A"},b={uf:"RO",municipality:"Cidade B"};
  assert.deepEqual(parentAmendmentTerritory(a),{uf:"RO",municipality:""});
  const state=parentAmendmentTerritory(b);assert.deepEqual(state,{uf:"RO",municipality:""});
  assert.deepEqual(parentAmendmentTerritory(state),{uf:"",municipality:""});
  assert.deepEqual(parentAmendmentTerritory({uf:"",municipality:""}),{uf:"",municipality:""});
  const searched={uf:"SC",municipality:"Cidade A"};assert.deepEqual(parentAmendmentTerritory(searched),{uf:"SC",municipality:""});
});

test('saldo municipal não agrega zero quando outra emenda tem operando ausente',async()=>{
 const {summarizeMunicipalityExecution}=await server.ssrLoadModule('/app/amendments-map-model.ts');
 const metric=(amount,coverage)=>({amount,coverage,formula:'synthetic',unlocated:0});
 const rows=['202600010001','202600010002'].map((amendment,index)=>({amendment,municipalFinancials:[{version:1,uf:'RO',municipality:'Cidade',metrics:{committed:metric(0,'confirmed'),paid:metric(null,'unavailable'),withoutCommitment:metric(index?null:0,index?'unavailable':'confirmed')}}]}));
 assert.equal(summarizeMunicipalityExecution('RO','Cidade',rows.map(r=>r.amendment),rows).withoutCommitment.amount,null);
});

test('multisseleção territorial usa união com identidade UF+município sem repetir emendas',async()=>{
 const {normalizeTerritoryFilter,toggleTerritoryState,toggleTerritoryMunicipality}=await server.ssrLoadModule('/app/amendments-map-model.ts');
 const rows=[unified('202600010001',[{municipality:'Cidade',uf:'RO'}]),unified('202600010002',[{municipality:'Outra',uf:'RO'}]),unified('202600010003',[{municipality:'Cidade',uf:'SC'}]),unified('202600010004',[{municipality:'Curitiba',uf:'PR'}]),unified('202600010005',[{municipality:'Cidade',uf:'RO'},{municipality:'Curitiba',uf:'PR'}])];
 const filter={states:['RO'],municipalities:[{uf:'RO',municipality:'Cidade'},{uf:'PR',municipality:'Curitiba'}]};
 assert.deepEqual(rows.filter(row=>matchesAmendmentTerritory(row,filter)).map(row=>row.amendment),['202600010001','202600010002','202600010004','202600010005']);
 const cities={states:[],municipalities:[{uf:'RO',municipality:'Cidade'},{uf:'SC',municipality:'Cidade'}]};assert.equal(normalizeTerritoryFilter(cities).municipalities.length,2);
 let selection=toggleTerritoryState(filter,'RO');assert.equal(selection.municipalities.length,2);assert.equal(rows.filter(row=>matchesAmendmentTerritory(row,selection)).length,3);
 selection=toggleTerritoryMunicipality(selection,{uf:'ro',municipality:'CIDADE'});assert.deepEqual(selection.municipalities,[{uf:'PR',municipality:'Curitiba'}]);
 assert.throws(()=>normalizeTerritoryFilter({states:['INVALID'],municipalities:[]}));assert.equal(matchesAmendmentTerritory(rows[0],{states:['INVALID'],municipalities:[]}),false);
 assert.equal(matchesAmendmentTerritory(rows[0],{states:[],municipalities:[]}),true);
});

test('adicionar território abre foco sem alterar união; remover marca preserva navegação independente',async()=>{
 const {focusAfterTerritoryFilterChange}=await server.ssrLoadModule('/app/amendments-map-model.ts');
 const empty={states:[],municipalities:[]},first={states:['RO'],municipalities:[]};
 assert.deepEqual(focusAfterTerritoryFilterChange(empty,first,{uf:'',municipality:''}),{uf:'RO',municipality:''});
 const both={states:['RO'],municipalities:[{uf:'RO',municipality:'Cidade'},{uf:'SC',municipality:'Cidade'}]};
 assert.deepEqual(focusAfterTerritoryFilterChange(first,both,{uf:'RO',municipality:''}),{uf:'SC',municipality:'Cidade'});
 assert.deepEqual(both.states,['RO']);assert.equal(both.municipalities.length,2);
 assert.deepEqual(focusAfterTerritoryFilterChange(both,empty,{uf:'SC',municipality:'Cidade'}),{uf:'SC',municipality:'Cidade'});
});
