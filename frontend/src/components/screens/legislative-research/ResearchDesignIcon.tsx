import type {CSSProperties} from 'react';
const assets = {
  newDraft:'0164129862532458.svg', brand:'18c372d5a61d364a.svg', calendar:'8725fd1da16e13a6.svg',
  theme:'b26898471b64048a.svg', research:'7a0f2a6825a38b98.svg',
  production:'0966cc138a2bdd97.svg', draft:'e9ef1897c0538e9f.svg',
  monitor:'0ab3e750373a0675.svg', chamber:'0f6864a900e0d80e.svg',
  team:'c0c2d5e6d6596f7e.svg', saved:'c70ec2e27afa8d98.svg',
  searchField:'c1a80d3d29f04e14.svg', search:'07385b66efd012c1.svg',
  filters:'798f3aa5fe1f3534.svg', draftAction:'d2a15138cfc3ed75.svg',
  monitorAction:'e439e7e5a5542a27.svg', proceeding:'a5d786526c1a7a7a.svg',
  proceedingMuted:'3b3d13af771408c9.svg', download:'d5971435a3160784.svg',
  ai:'0aac9589dcce542a.svg', export:'1ed9c987b9aad585.svg',
} as const;
export function ResearchDesignIcon({name}: {name:keyof typeof assets}) {
  return <img src={'/assets/figma/legislative-research/'+assets[name]} alt="" aria-hidden="true" width={18} height={18} style={{display:'inline-block',flexShrink:0,verticalAlign:'middle'} as CSSProperties} />;
}
export const researchNavigationIcons: Record<string,keyof typeof assets> = {
 '/pesquisa-legislativa':'research', '/producao-legislativa':'production',
 '/cadastro-proposicao':'draft','/monitoramento-legislativo':'monitor',
 '/posicao-camara':'chamber','/gestao-acessos':'team',
};

