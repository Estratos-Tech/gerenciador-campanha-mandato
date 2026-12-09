import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=s=>`data:text/javascript;base64,${Buffer.from(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText).toString('base64')}`;
const nav=compile(await readFile(new URL('../../lib/mandato-navigation-v2.ts',import.meta.url),'utf8')),profiles=compile(await readFile(new URL('../../lib/mandato-profiles-v2.ts',import.meta.url),'utf8'));
const source=(await readFile(new URL('../fixtures/mandato-governance-v2-source.ts',import.meta.url),'utf8')).replaceAll('"../../lib/mandato-navigation-v2"',JSON.stringify(nav)).replaceAll('"../../lib/mandato-profiles-v2"',JSON.stringify(profiles));
export const {createGovernanceV2Fixture}=await import(compile(source));
