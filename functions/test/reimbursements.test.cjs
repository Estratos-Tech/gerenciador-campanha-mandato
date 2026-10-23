const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseInvoice,invoiceKey,transition,parseAttachment,verifyAttachment}=require('../lib/reimbursements-core');
const invoice={supplier:'Fornecedor de teste',supplierDocument:'11.222.333/0001-81',number:'00123',issuedAt:'2026-10-20',amountCents:85000,category:'Hospedagem',description:'Documento para revisão interna',paid:true};
test('fiscal amounts are integer cents and invalid dates fail before persistence',()=>{
 assert.equal(parseInvoice(invoice).supplierDocument,'11222333000181');
 for(const amountCents of [0,-1,NaN,2.3,1000000001])assert.throws(()=>parseInvoice({...invoice,amountCents}));
 for(const issuedAt of ['2026-02-30','20/10/2026','not-a-date'])assert.throws(()=>parseInvoice({...invoice,issuedAt}));
});
test('duplicate identity ignores formatted tax numbers and numeric leading zeros',()=>{
 const a=parseInvoice(invoice),b=parseInvoice({...invoice,supplierDocument:'11222333000181',number:'123'});
 assert.equal(invoiceKey(a),invoiceKey(b));
 assert.notEqual(invoiceKey(a),invoiceKey({...a,issuedAt:'2026-10-19'}));
});
test('approval requires review; submission requires attachment and paid declaration',()=>{
 assert.throws(()=>transition('draft','approve',true,true,''));
 assert.throws(()=>transition('draft','submit',false,true,''));
 assert.throws(()=>transition('draft','submit',true,false,''));
 assert.equal(transition('draft','submit',true,true,''),'review');
 assert.equal(transition('review','approve',true,true,''),'approved');
 assert.throws(()=>transition('approved','approve',true,true,''));
 assert.throws(()=>transition('review','reject',true,true,''));
 assert.equal(transition('review','reject',true,true,'Documento ilegível'),'rejected');
 assert.equal(transition('approved','reopen',true,true,''),'draft');
 assert.equal(transition('draft','archive',false,false,''),'archived');
 assert.equal(transition('archived','reopen',false,false,''),'draft');
 for(const action of ['send','paid','sent','reimbursed'])assert.throws(()=>transition('approved',action,true,true,''));
});
test('private attachment accepts only supported signatures, bounded size and canonical base64',()=>{
 const base64=Buffer.from('%PDF-1.4\nTest fixture').toString('base64');
 const file=parseAttachment({name:'../nota.pdf',base64});
 assert.equal(file.type,'application/pdf');assert.equal(file.name,'.._nota.pdf');
 assert.equal(verifyAttachment(file.chunks,file.sha256),base64);
 assert.throws(()=>verifyAttachment([Buffer.from('modified').toString('base64')],file.sha256));
 assert.throws(()=>parseAttachment({name:'fake.pdf',base64:Buffer.from('<script>alert(1)</script>').toString('base64')}));
 assert.throws(()=>parseAttachment({name:'large.pdf',base64:Buffer.alloc(2*1024*1024+1).toString('base64')}));
 assert.throws(()=>parseAttachment({name:'bad.pdf',base64:'!!!!'}));
});
