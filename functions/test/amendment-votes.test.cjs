const {test}=require('node:test');const assert=require('node:assert/strict');
const {amendmentVotes,confirmedObject,voteDigest,reviewedLinks}=require('../lib/amendment-votes');
// Synthetic fixtures only; never shipped as reviewed links.
const vote={id:'123-1',objetosPossiveis:[{id:123,siglaTipo:'EMP'}],descricao:'Aprovada emenda',data:'2025-01-01'};
const link={amendment:'202543600004',year:2025,propositionId:123,voteId:'123-1',evidenceUrl:'https://www.congressonacional.leg.br/example',evidenceQuote:'202543600004 fixture',reviewedAt:'2026-10-20',kind:'direct-amendment-approval',voteSha256:voteDigest(vote)};
test('no unreviewed associations are shipped; matching names or years never creates one',async()=>{assert.deepEqual(reviewedLinks,[]);assert.equal((await amendmentVotes(link.amendment,2025)).status,'unconfirmed');assert.equal((await amendmentVotes(link.amendment,2026,[link])).status,'unconfirmed');assert.equal((await amendmentVotes('43600004',2025,[link])).status,'unconfirmed');});
test('whole budget, multiple possible objects, changed evidence and unrelated propositions are rejected',()=>{
 assert.equal(confirmedObject(link,vote),true);
 for(const v of [{...vote,objetosPossiveis:[{id:123,siglaTipo:'PL'}]},{...vote,objetosPossiveis:[...vote.objetosPossiveis,{id:456,siglaTipo:'EMP'}]},{...vote,objetosPossiveis:[{id:456,siglaTipo:'EMP'}]}])assert.equal(confirmedObject({...link,voteSha256:voteDigest(v)},v),false);
 assert.equal(confirmedObject(link,{...vote,descricao:'Requerimento aprovado'}),false);
 assert.equal(confirmedObject({...link,evidenceUrl:'https://www.camara.leg.br.evil.example/'},vote),false);
 assert.equal(confirmedObject({...link,evidenceQuote:'same author'},vote),false);
});
test('official full-list endpoint preserves original votes, including obstruction; missing deputies not inferred',async()=>{
 const original=global.fetch;global.fetch=async url=>new Response(JSON.stringify(String(url).endsWith('/votos')?{dados:[{deputado_:{id:1,nome:'Fixture',siglaUf:'RO',siglaPartido:'X'},tipoVoto:'Obstrução'}],links:[]}:{dados:vote}));
 try{const r=await amendmentVotes(link.amendment,2025,[link]);assert.equal(r.status,'confirmed');assert.equal(r.votings[0].votes.length,1);assert.equal(r.votings[0].votes[0].vote,'Obstrução');}finally{global.fetch=original;}
});
test('duplicate or partial pages fail closed instead of displaying partial tally',async()=>{
 const original=global.fetch;global.fetch=async url=>new Response(JSON.stringify(String(url).endsWith('/votos')?{dados:[{deputado_:{id:1,nome:'Fixture'},tipoVoto:'Sim'}],links:[{rel:'next'}]}:{dados:vote}));
 try{await assert.rejects(()=>amendmentVotes(link.amendment,2025,[link]),/incompleta/);}finally{global.fetch=original;}
});
test('official API failure never becomes no voting or no votes',async()=>{const original=global.fetch;global.fetch=async()=>new Response('',{status:503});try{await assert.rejects(()=>amendmentVotes(link.amendment,2025,[link]));}finally{global.fetch=original;}});
