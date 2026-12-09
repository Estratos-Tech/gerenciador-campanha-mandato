import {buildMandatoFixture,serveMandatoFixture} from './helpers/mandato-fixture.mjs';
const fixture=await buildMandatoFixture('governance-v2');
if(!process.argv.includes('--build-only'))serveMandatoFixture(fixture,5201);
