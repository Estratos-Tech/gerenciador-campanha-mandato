import { useState } from 'react';
import { Check, LockKeyhole, Plus, UsersRound } from 'lucide-react';
import { V2_PERMISSIONS } from '../../functions/src/mandato-permission-catalog';
import '../../firebase-app/governance-preview.css';
import './permissions-preview.css';

type Profile = {id:string;name:string;system?:boolean;permissionIds:string[]};
type Member = {id:string;name:string;state:'active'|'invited';profileIds:string[]};
const areas = [{id:'office',name:'Gestão do Gabinete'},{id:'legislative',name:'Legislativo'},{id:'budget',name:'Orçamento'},{id:'political',name:'Atuação Política'}];
const idsFor = (area:string) => V2_PERMISSIONS.filter(p=>p.areaId===area).map(p=>p.id);
const initialProfiles:Profile[] = [
 {id:'gestor_gabinete',name:'Gestor do gabinete',system:true,permissionIds:idsFor('office')},
 {id:'assessor_legislativo',name:'Assessor legislativo',permissionIds:idsFor('legislative')},
 {id:'assessor_orcamento',name:'Assessor de orçamento',permissionIds:idsFor('budget')},
 {id:'articulacao_territorial',name:'Articulação política',permissionIds:['politica.liderancas.read','politica.liderancas.write','politica.eventos.read','politica.eventos.write']},
 {id:'recepcao',name:'Recepção',permissionIds:['politica.recepcao.read','politica.atendimentos.create']},
 {id:'comunicacao',name:'Comunicação',permissionIds:['politica.segmentos.read','politica.comunicacao.send']},
];
// Full local plan ceiling expressed as explicit registered IDs, never a wildcard.
const planCeiling = new Set(V2_PERMISSIONS.map(p=>p.id));
const initialMembers:Member[] = [
 {id:'member-1',name:'Elena Vance',state:'active',profileIds:['gestor_gabinete']},
 {id:'member-2',name:'Carlos Mendes',state:'active',profileIds:['assessor_orcamento','recepcao']},
 {id:'member-3',name:'Juliana Rocha',state:'invited',profileIds:['recepcao']},
];
export function PermissionsPreview(){
 const [profiles,setProfiles]=useState(initialProfiles);
 const [members,setMembers]=useState(initialMembers);
 const [selectedId,setSelectedId]=useState('assessor_orcamento');
 const [tab,setTab]=useState<'profiles'|'team'>('profiles');
 const [notice,setNotice]=useState('');
 const [editingMember,setEditingMember]=useState<string|null>(null);
 const selected=profiles.find(p=>p.id===selectedId)!;
 const effective=(member:Member)=>member.state!=='active'?[]:[...new Set(profiles.filter(p=>member.profileIds.includes(p.id)).flatMap(p=>p.permissionIds))].filter(id=>planCeiling.has(id));
 function togglePermission(id:string){
  if(selected.system||!planCeiling.has(id))return;
  setProfiles(rows=>rows.map(p=>p.id!==selectedId?p:{...p,permissionIds:p.permissionIds.includes(id)?p.permissionIds.filter(value=>value!==id):[...p.permissionIds,id]}));
 }
 function createProfile(){const id=crypto.randomUUID();setProfiles(rows=>[...rows,{id,name:'Novo perfil personalizado',permissionIds:[]}]);setSelectedId(id);setTab('profiles');setNotice('Perfil criado nesta sessão.');}
 return <section className="mp-governance-preview mp-permissions-embedded">
  <header className="mp-gov-page-head"><div><p>GESTÃO DO GABINETE · ACESSOS</p><h1>Equipe e matriz de permissões</h1><span>Ações do catálogo C02 v2, limitadas ao plano e ao escopo de cada recurso.</span></div><button type="button" className="mp-gov-primary" onClick={createProfile}><Plus size={16}/>Novo perfil customizado</button></header>
  <p className="canonical-plan">Plano simulado · {planCeiling.size} ações disponíveis. Alterações mantidas nesta sessão.</p>
  {notice&&<p className="mp-gov-notice" role="status">{notice}</p>}
  <div className="mp-gov-tabs" aria-label="Equipe e perfis"><button type="button" aria-pressed={tab==='profiles'} onClick={()=>setTab('profiles')}>Perfis e permissões ({profiles.length})</button><button type="button" aria-pressed={tab==='team'} onClick={()=>setTab('team')}>Equipe ({members.length})</button></div>
  {tab==='profiles'?<div className="mp-gov-profile-layout">
   <section className="mp-gov-panel mp-gov-profile-list"><header><strong>Perfis de acesso</strong></header>{profiles.map(p=><button type="button" key={p.id} aria-current={p.id===selectedId?'true':undefined} onClick={()=>setSelectedId(p.id)}>{p.system?<LockKeyhole size={17}/>:<UsersRound size={17}/>}<span><strong>{p.name}</strong><small>{p.system?'Sistema protegido':'Personalizável'} · {p.permissionIds.length} ações</small></span>{p.id===selectedId&&<Check size={16}/>}</button>)}</section>
   <section className="mp-gov-panel mp-gov-editor"><header><div><small>PERFIL SELECIONADO</small><h2>{selected.name}</h2></div><button type="button" className="mp-gov-primary" disabled={selected.system||!selected.name.trim()} onClick={()=>setNotice('Perfil atualizado nesta sessão. Nenhuma permissão real foi alterada.')}><Check size={16}/>Salvar perfil</button></header>
   <label className="mp-gov-field"><span>Nome do perfil</span><input maxLength={80} value={selected.name} disabled={selected.system} onChange={e=>setProfiles(rows=>rows.map(p=>p.id===selectedId?{...p,name:e.target.value}:p))}/></label>
   {selected.system&&<p className="canonical-plan">Perfil de gestão protegido. Seus grants são explícitos e não concedem automaticamente acesso aos demais módulos.</p>}
   {areas.map(area=><fieldset className="canonical-area" key={area.id}><legend>{area.name}</legend>{V2_PERMISSIONS.filter(p=>p.areaId===area.id).map(permission=><label className="canonical-permission" key={permission.id}><input type="checkbox" checked={selected.permissionIds.includes(permission.id)} disabled={selected.system||!planCeiling.has(permission.id)} onChange={()=>togglePermission(permission.id)}/><span><strong>{permission.label}</strong><code>{permission.id}</code></span></label>)}</fieldset>)}
   </section>
  </div>:<section className="mp-gov-panel mp-gov-team"><header><div><strong>Integrantes e permissões efetivas</strong><small>União dos perfis atribuídos ∩ teto do plano. O escopo do recurso continua sendo validado pelo servidor.</small></div></header><div className="mp-gov-table-wrap"><table><thead><tr><th>Integrante</th><th>Estado</th><th>Perfis atribuídos</th><th>Permissões efetivas</th><th>Ação</th></tr></thead><tbody>{members.map(member=><tr key={member.id}><td><strong>{member.name}</strong></td><td>{member.state==='active'?'Ativo':'Convite pendente'}</td><td>{member.profileIds.map(id=>profiles.find(p=>p.id===id)?.name).filter(Boolean).join(' · ')||'Nenhum perfil'}</td><td><details><summary>{effective(member).length} ações</summary><ul>{effective(member).map(id=><li key={id}><code>{id}</code></li>)}</ul>{member.state==='invited'&&<p>O convite não concede acesso antes da ativação.</p>}</details></td><td><button type="button" className="mp-gov-secondary" disabled={member.id==='member-1'} onClick={()=>setEditingMember(editingMember===member.id?null:member.id)}>Atribuir perfis</button></td></tr>)}</tbody></table></div>
   {editingMember&&<fieldset className="canonical-area"><legend>Perfis de {members.find(m=>m.id===editingMember)?.name}</legend>{profiles.map(profile=><label className="canonical-permission" key={profile.id}><input type="checkbox" checked={members.find(m=>m.id===editingMember)!.profileIds.includes(profile.id)} onChange={()=>{setMembers(rows=>rows.map(member=>member.id!==editingMember?member:{...member,profileIds:member.profileIds.includes(profile.id)?member.profileIds.filter(id=>id!==profile.id):[...member.profileIds,profile.id]}));setNotice('Atribuição atualizada nesta sessão.');}}/><span>{profile.name}</span></label>)}</fieldset>}
  </section>}
 </section>;
}
