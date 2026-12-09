import type { Plugin } from 'vite';
import { resolve, dirname } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
const root = resolve(import.meta.dirname, '..');
/** Isolated preview graph: originals are reused, all Firebase adapters are replaced. */
export function legacyPreviewPlugin(): Plugin {
  return {name:'legacy-preview-isolation',enforce:'pre',
    resolveId(source,importer){
      if(!source.endsWith('?legacyMock')) return;
      const raw=source.slice(0,-11);
      const base=raw.startsWith('@/')?resolve(root,raw.slice(2)):raw.startsWith('.')?resolve(dirname(importer!.split('?')[0]),raw):raw;
      if(base===resolve(root,'lib/firebase'))return resolve(root,'app/legacy-preview/mock-runtime.ts');
      const file=['','.tsx','.ts','.mjs','.js'].map(ext=>base+ext).find(existsSync);
      if(file)return file+'?legacyMock';
    },
    load(id){if(id.endsWith('?legacyMock'))return readFileSync(id.slice(0,-11),'utf8');},
    transform(code,id){
      if(!id.endsWith('?legacyMock'))return;
      if(id.includes('/app/strategy-view.tsx?'))code=("let previewStrategyPath = '/estrategias';\n"+code).replaceAll('window.location.pathname', 'previewStrategyPath').replace(/window\.history\.(?:pushState|replaceState)\(\{\}, '', ([^;]+)\);/g,'previewStrategyPath = $1;');
      return code.replace(/(from\s*|import\s*)(['"])([^'"]+)\2/g,(match,prefix,quote,source)=>{
        let target=source;
        if(source==='firebase/functions'||source==='firebase/firestore'||source==='firebase/storage'||source==='@/lib/firebase')target='/app/legacy-preview/mock-runtime.ts';
        else if(source==='@/lib/tse-results')target='/app/legacy-preview/mock-tse.ts';
        else if(source==='@/lib/mandate-public-client')target='/app/legacy-preview/mock-public.ts';
        else if((source.startsWith('.')||source.startsWith('@/app/')||source.startsWith('@/lib/'))&&!/\.(css|json|svg)$/.test(source))target=source+'?legacyMock';
        if(target.startsWith('/app/legacy-preview/'))target=resolve(root,target.slice(1));
        return prefix+quote+target+quote;
      });
    },
  };
}
