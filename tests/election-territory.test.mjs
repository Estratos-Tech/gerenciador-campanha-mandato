import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const data=JSON.parse(fs.readFileSync(new URL('../public/data/tse-df-ra-2026.json',import.meta.url)));
const previous=JSON.parse(fs.readFileSync(new URL('../lib/tse-ra-results-2026-ulissis.json',import.meta.url)));
test('every candidate RA breakdown reconciles with their section total',()=>{assert.equal(data.turn,1);assert.ok(Object.keys(data.candidates).length>500);for(const c of Object.values(data.candidates)){assert.equal(c.regions.reduce((s,r)=>s+r.votes,0)+c.unmappedVotes,c.totalVotes);assert.ok(c.regions.every(r=>r.votes>=0));}});
test('new all-candidate aggregation preserves previously verified Ulissis total',()=>{assert.equal(data.candidates[`${previous.officeCode}-${previous.candidateNumber}`].totalVotes,previous.totalVotes);});
