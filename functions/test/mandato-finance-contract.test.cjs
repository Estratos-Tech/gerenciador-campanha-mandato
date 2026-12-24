const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseMandatoFinanceRequest:parse,FinanceContractError}=require('../lib/mandato-finance-contract');
const base={version:1,tenantId:'cabinet-a'};
const mutation={operationId:'00000000-0000-4000-8000-000000000001',expectedRevision:null};
const values={description:'Material de teste',category:'Outros',partyType:'PJ',supplier:'Fornecedor de teste',cpfCnpj:'',pixKeyType:'',pixKey:'',quantity:2,unitValue:25,vehicleRentalValue:0,phase1Value:25,phase2Value:25,contractedPeopleCount:0,status:'committed',forecastFunding:'campaign',phase1Paid:false,phase2Paid:false,dueDate:'2026-12-10',paymentDate:'',paymentMethod:'',invoiceNumber:'',receiptUrl:'',notes:''};
const expense=(extra={})=>({...base,...mutation,action:'saveExpense',id:null,values:{...values,...extra}});
const bad=value=>assert.throws(()=>parse(value),FinanceContractError);

test('rejects client authority, tenant escape, unknown version/action and inherited payloads',()=>{
 for(const extra of [{version:2},{tenantId:'a/b'},{tenantId:''},{uid:'other'},{permissions:['*']},{createdBy:'other'},{action:'__proto__'}])bad({...base,action:'summary',...extra});
 bad(Object.assign(Object.create({tenantId:'other'}),base,{action:'summary'}));
 for(const value of [null,[],{},'summary'])bad(value);
});
test('pagination is bounded; resource filters and export scope cannot drift',()=>{
 assert.equal(parse({...base,action:'list',resource:'expenses'}).pageSize,50);
 for(const pageSize of [0,-1,101,1.5,NaN,'50'])bad({...base,action:'list',resource:'expenses',pageSize});
 bad({...base,action:'list',resource:'expenses',cursor:'forged'});
 bad({...base,action:'list',resource:'fuel',filter:{status:'paid'}});
 bad({...base,action:'list',resource:'contractors',purpose:'accountantExport'});
 bad({...base,action:'list',resource:'expenses',purpose:'accountantExport',filter:{search:'private'}});
 assert.equal(parse({...base,action:'list',resource:'fuel',purpose:'accountantExport'}).purpose,'accountantExport');
});
test('period dates are inclusive valid dates, ordered and explicit about their basis',()=>{
 const query={...base,action:'list',resource:'expenses',filter:{period:{dateBasis:'dueDate',start:'2024-02-29',end:'2024-02-29'}}};
 assert.deepEqual(parse(query).filter.period,query.filter.period);
 for(const period of [{dateBasis:'createdAt',start:'2026-01-01',end:'2026-01-02'},{dateBasis:'dueDate',start:'2026-02-30',end:'2026-03-01'},{dateBasis:'paymentDate',start:'2026-12-02',end:'2026-12-01'}])bad({...query,filter:{period}});
});
test('manual expense cannot overwrite server provenance or financial evidence',()=>{
 assert.equal(parse(expense()).values.phase1Value,25);
 for(const extra of [{source:'manual'},{totalValue:1},{bankDocument:'fake'},{tenantId:'other'},{createdByName:'other'},{contractId:'another'},{accountingIdentifier:'other'},{isBudgetEnvelope:true}])bad(expense(extra));
});
test('expense validation preserves phase total, paid declaration and forecast separation',()=>{
 for(const extra of [{phase1Value:20},{vehicleRentalValue:51},{quantity:0},{phase1Value:Infinity},{phase1Value:-1},{phase1Value:25.001},{contractedPeopleCount:1.5},{receiptUrl:'javascript:alert(1)'},{receiptUrl:'https://user:password@example.test/file'}])bad(expense(extra));
 bad(expense({status:'paid'}));
 bad(expense({status:'planned',phase1Paid:true}));
 bad(expense({status:'planned',paymentMethod:'PIX'}));
 assert.equal(parse(expense({status:'paid',phase1Paid:true,paymentDate:'2026-12-08'})).values.status,'paid');
 assert.equal(parse(expense({status:'planned'})).values.status,'planned');
});
test('creation and update require the matching revision shape and a valid operation id',()=>{
 bad({...expense(),id:'existing'});
 bad({...expense(),expectedRevision:'abcdefghijklmnop'});
 bad({...expense(),id:'existing',expectedRevision:'short'});
 bad({...expense(),operationId:'not-a-uuid'});
 assert.equal(parse({...expense(),id:'existing',expectedRevision:'abcdefghijklmnop'}).id,'existing');
});
test('vehicle range, creation-only semantics and server active flag are enforced',()=>{
 const values={plate:'test-01',model:'Modelo',owner:'Equipe de teste',link:'Cedido',contractNumber:'',startDate:'',endDate:'',driver:'',rentalValue:0,notes:''};
 const request={...base,...mutation,action:'createVehicle',values};
 assert.equal(parse(request).values.plate,'TEST-01');
 bad({...request,values:{...values,startDate:'2026-12-10',endDate:'2026-12-09'}});
 bad({...request,values:{...values,active:false}});
 bad({...request,expectedRevision:'abcdefghijklmnop'});
 assert.equal(parse({...request,values:{...values,startDate:'2026-12-10'}}).values.startDate,'2026-12-10');
});
test('fuel accepts declared total without inventing liters and refuses invalid amounts',()=>{
 const values={date:'2026-12-08',vehiclePlate:'test-01',vehicleLink:'Cedido',contractLinked:'',driver:'',stationName:'',stationCnpj:'',invoiceNumber:'1',liters:0,valuePerLiter:0,totalValue:50,paymentMethod:'',phase:'1',receiptUrl:'',notes:''};
 const request={...base,...mutation,action:'createFuel',values};
 assert.equal(parse(request).values.totalValue,50);
 for(const extra of [{totalValue:0},{totalValue:-1},{phase:'both'},{date:'2026-02-30'},{bankDocument:'fake'}])bad({...request,values:{...values,...extra}});
});
test('settings and categories reject dangerous limits, server fields and unknown imports',()=>{
 const values={phase1Budget:100,phase2Budget:100,personnelLimit:10,vehicleRentalPercentLimit:20,fuelLimit:100};
 const request={...base,...mutation,action:'saveSettings',values};
 assert.equal(parse(request).values.vehicleRentalPercentLimit,20);
 for(const extra of [{vehicleRentalPercentLimit:101},{personnelLimit:1.5},{updatedBy:'other'},{fuelLimit:NaN}])bad({...request,values:{...values,...extra}});
 assert.equal(parse({...base,...mutation,action:'addCategory',name:' Nova   categoria '}).name,'Nova categoria');
 bad({...base,...mutation,action:'addCategory',name:' '.repeat(5)});
 bad({...base,...mutation,action:'seedWorkbook'});
 bad({...base,...mutation,action:'applyImport'});
 assert.equal(parse({...base,action:'inspectOperation',operationId:mutation.operationId}).action,'inspectOperation');
});
