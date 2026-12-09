import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { X } from 'lucide-react';

type Person = { id: string; name: string; email: string; initials: string };
type Amendment = { number: string; theme: string; allocation: number | null };
// Dados sintéticos exclusivos da prévia; não representam pessoas ou valores oficiais.
const people: Person[] = [
  { id: 'p1', name: 'Marina Costa', email: 'marina.costa@example.test', initials: 'MC' },
  { id: 'p2', name: 'Carlos Mendes', email: 'carlos.mendes@example.test', initials: 'CM' },
  { id: 'p3', name: 'Ana Oliveira', email: 'ana.oliveira@example.test', initials: 'AO' },
];
const amendments: Amendment[] = [
  { number: '41230001', theme: 'Saúde', allocation: 1200000 },
  { number: '41230002', theme: 'Educação', allocation: 850000 },
  { number: '41230003', theme: 'Assistência social', allocation: null },
];
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
function PersonOption({ person }: { person: Person }) {
  const portrait = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="24" fill="#dce8fb"/><circle cx="24" cy="18" r="9" fill="#a67e67"/><path d="M7 48c1-12 8-19 17-19s16 7 17 19" fill="#5473a4"/><path d="M15 18c0-10 5-14 10-14 7 0 11 5 10 14-4-1-6-4-7-6-4 4-8 6-13 6" fill="#473a34"/></svg>`)}`;
  return <><span className="mp-event-option-avatar" aria-hidden="true"><img src={portrait} alt=""/></span><span className="mp-event-option-copy"><strong>{person.name}</strong><small>{person.email}</small></span></>;
}
export function EventSelectors() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<'requester' | 'staff' | 'amendments' | null>(null);
  const [requester, setRequester] = useState('');
  const [staff, setStaff] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [requesterSearch, setRequesterSearch] = useState('');
  const [staffSearch, setStaffSearch] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(null); };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  const requesterPerson = people.find(person => person.id === requester);
  const toggle = (value: string, setter: Dispatch<SetStateAction<string[]>>) => setter(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  const filterPeople = (query: string) => people.filter(person => `${person.name} ${person.email}`.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
  const matchingAmendments = amendments.filter(item => item.number.includes(search.trim()));
  return <div className="mp-event-selector-stack" ref={rootRef} onKeyDown={event => { if (event.key === 'Escape') setOpen(null); }}>
    <fieldset className="mp-event-selector"><legend>Solicitante / contato local</legend><div className="mp-event-search-select"><div className="mp-event-search-control"><input type="search" aria-label="Pesquisar solicitante por nome ou e-mail" placeholder="Pesquisar solicitante" value={requesterSearch} onFocus={() => setOpen('requester')} onChange={event => { setRequesterSearch(event.target.value); setOpen('requester'); }}/><button type="button" aria-label="Mostrar solicitantes" aria-expanded={open === 'requester'} aria-controls="mp-requester-options" onClick={() => setOpen(open === 'requester' ? null : 'requester')}>⌄</button></div>{open === 'requester' && <div className="mp-event-option-list" id="mp-requester-options">{filterPeople(requesterSearch).map(person => <label className="mp-event-option" key={person.id}><input type="radio" name="requester" checked={requester === person.id} onChange={() => { setRequester(person.id); setRequesterSearch(''); setOpen(null); }}/><PersonOption person={person}/></label>)}{filterPeople(requesterSearch).length === 0 && <p>Nenhum solicitante encontrado.</p>}</div>}</div>{requesterPerson && <div className="mp-event-selection"><span className="mp-event-badge">{requesterPerson.name}<button type="button" aria-label={`Remover solicitante ${requesterPerson.name}`} onClick={() => setRequester('')}><X size={13}/></button></span></div>}</fieldset>
    <fieldset className="mp-event-selector"><legend>Assessores</legend><div className="mp-event-search-select"><div className="mp-event-search-control"><input type="search" aria-label="Pesquisar assessores por nome ou e-mail" placeholder="Pesquisar assessores" value={staffSearch} onFocus={() => setOpen('staff')} onChange={event => { setStaffSearch(event.target.value); setOpen('staff'); }}/><button type="button" aria-label="Mostrar assessores" aria-expanded={open === 'staff'} aria-controls="mp-staff-options" onClick={() => setOpen(open === 'staff' ? null : 'staff')}>⌄</button></div>{open === 'staff' && <div className="mp-event-option-list" id="mp-staff-options">{filterPeople(staffSearch).map(person => <label className="mp-event-option" key={person.id}><input type="checkbox" checked={staff.includes(person.id)} onChange={() => toggle(person.id, setStaff)}/><PersonOption person={person}/></label>)}{filterPeople(staffSearch).length === 0 && <p>Nenhum assessor encontrado.</p>}</div>}</div><div className="mp-event-selection">{people.filter(person => staff.includes(person.id)).map(person => <span className="mp-event-badge" key={person.id}>{person.name}<button type="button" aria-label={`Remover assessor ${person.name}`} onClick={() => toggle(person.id, setStaff)}><X size={13}/></button></span>)}</div></fieldset>
    <fieldset className="mp-event-selector"><legend>Emendas ligadas à visita</legend><div className="mp-event-search-select"><div className="mp-event-search-control"><input type="search" aria-label="Pesquisar emendas por número" placeholder="Pesquisar número da emenda" value={search} onFocus={() => setOpen('amendments')} onChange={event => { setSearch(event.target.value); setOpen('amendments'); }}/><button type="button" aria-label="Mostrar emendas" aria-expanded={open === 'amendments'} aria-controls="mp-amendment-options" onClick={() => setOpen(open === 'amendments' ? null : 'amendments')}>⌄</button></div>{open === 'amendments' && <div className="mp-event-option-list" id="mp-amendment-options">{matchingAmendments.map(item => <label className="mp-event-option" key={item.number}><input type="checkbox" checked={selected.includes(item.number)} onChange={() => toggle(item.number, setSelected)}/><span className="mp-event-option-copy"><strong>{item.number} · {item.theme}</strong><small>Dotação: {item.allocation === null ? 'Não disponível' : currency.format(item.allocation)}</small></span></label>)}{matchingAmendments.length === 0 && <p>Nenhuma emenda encontrada.</p>}</div>}</div><div className="mp-event-selection">{amendments.filter(item => selected.includes(item.number)).map(item => <span className="mp-event-badge" key={item.number}>{item.number} · {item.theme}<button type="button" aria-label={`Remover emenda ${item.number}`} onClick={() => toggle(item.number, setSelected)}><X size={13}/></button></span>)}</div></fieldset>
  </div>;
}
