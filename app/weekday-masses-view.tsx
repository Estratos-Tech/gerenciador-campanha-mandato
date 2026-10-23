'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { CalendarDays, CheckCircle2, Church, Download, ExternalLink, LoaderCircle, Pencil, RefreshCw, Search } from 'lucide-react';
import { db, functions } from '@/lib/firebase';
import { catholicCommunities } from '@/lib/catholic-communities-data';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type DayKey = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday';
type WeekdayMasses = Record<DayKey, string[]>;
type Schedule = {
  id: string;
  communityId: string;
  communityName: string;
  communityType: 'parish' | 'chapel';
  region: string;
  address: string;
  parentParishName?: string;
  instagramUsername?: string | null;
  weekdayMasses?: Partial<WeekdayMasses>;
  sourceType?: 'instagram' | 'archdiocese' | 'manual' | 'not_found';
  sourceUrl?: string;
  status?: 'verified' | 'pending';
  confidence?: number;
};

const days: Array<{ key: DayKey; short: string; label: string }> = [
  { key: 'monday', short: 'Seg', label: 'Segunda-feira' },
  { key: 'tuesday', short: 'Ter', label: 'Terça-feira' },
  { key: 'wednesday', short: 'Qua', label: 'Quarta-feira' },
  { key: 'thursday', short: 'Qui', label: 'Quinta-feira' },
  { key: 'friday', short: 'Sex', label: 'Sexta-feira' },
  { key: 'saturday', short: 'Sáb', label: 'Sábado' },
];

const emptyWeekdays = (): WeekdayMasses => ({ monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [] });
const normalize = (value = '') => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
const sourceLabel = (source?: Schedule['sourceType']) => source === 'instagram' ? 'Instagram oficial' : source === 'archdiocese' ? 'Arquidiocese de Brasília' : source === 'manual' ? 'Conferência manual' : 'Ainda não localizado';
const countMasses = (schedule: Schedule) => days.reduce((total, day) => total + (schedule.weekdayMasses?.[day.key]?.length || 0), 0);

function callMusic(musicAction: string, data: Record<string, unknown> = {}) {
  return httpsCallable(functions, 'createPerson')({ action: 'music', musicAction, ...data });
}

export function WeekdayMassesView({ canManage, onBack, onSunday, tenantId }: { canManage: boolean; onBack: () => void; onSunday: () => void; tenantId: string }) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('all');
  const [type, setType] = useState<'all' | 'parish' | 'chapel'>('all');
  const [day, setDay] = useState<'all' | DayKey>('all');
  const [status, setStatus] = useState<'all' | 'verified' | 'pending'>('all');
  const [editing, setEditing] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [auditRun, setAuditRun] = useState<any>(null);

  useEffect(() => onSnapshot(query(collection(db, 'weekday_mass_schedules'), where('tenantId', '==', tenantId)), (snapshot) => {
    setSchedules(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as Schedule));
  }), [tenantId]);
  useEffect(() => onSnapshot(query(collection(db, 'weekday_mass_runs'), where('tenantId', '==', tenantId), orderBy('startedAt', 'desc'), limit(1)), (snapshot) => {
    setAuditRun(snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() });
  }), [tenantId]);

  const allSchedules = useMemo(() => {
    const audited = new Map(schedules.map((item) => [item.communityId || item.id, item]));
    return catholicCommunities.map((community) => {
      const saved = audited.get(community.id);
      return {
        ...saved,
        id: community.id,
        communityId: community.id,
        communityName: community.name,
        communityType: community.type === 'chapel' ? 'chapel' as const : 'parish' as const,
        region: community.region,
        address: community.address,
        parentParishName: community.parentParishName,
        weekdayMasses: { ...emptyWeekdays(), ...(saved?.weekdayMasses || {}) },
      };
    });
  }, [schedules]);
  const regions = useMemo(() => [...new Set(catholicCommunities.map((item) => item.region))].sort((a, b) => a.localeCompare(b, 'pt-BR')), []);
  const visible = useMemo(() => allSchedules.filter((item) => {
    const massCount = countMasses(item);
    if (region !== 'all' && item.region !== region) return false;
    if (type !== 'all' && item.communityType !== type) return false;
    if (status === 'verified' && !massCount) return false;
    if (status === 'pending' && massCount) return false;
    if (day !== 'all' && !(item.weekdayMasses?.[day]?.length)) return false;
    return normalize(`${item.communityName} ${item.region} ${item.address} ${item.instagramUsername || ''}`).includes(normalize(search));
  }).sort((a, b) => a.region.localeCompare(b.region, 'pt-BR') || (a.communityType === b.communityType ? a.communityName.localeCompare(b.communityName, 'pt-BR') : a.communityType === 'parish' ? -1 : 1)), [allSchedules, day, region, search, status, type]);
  const verified = allSchedules.filter((item) => countMasses(item) > 0).length;
  const auditInProgress = auditRun?.status === 'running' || auditRun?.status === 'preparing';

  async function refresh() {
    setBusy('refresh');
    setMessage('Iniciando a pesquisa: Instagram oficial primeiro e Arquidiocese quando faltar informação…');
    try {
      const response: any = await callMusic('refreshWeekdayMasses');
      setMessage(`Pesquisa iniciada para ${response.data.locations} locais em ${response.data.totalBatches} lotes. Os horários aparecerão automaticamente conforme a conferência avançar.`);
    } catch (error: any) {
      setMessage(error?.message || 'Não foi possível iniciar a pesquisa dos horários durante a semana.');
    } finally { setBusy(''); }
  }

  async function exportXlsx() {
    setBusy('export');
    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Missas semanais');
      sheet.columns = [
        { header: 'Tipo', key: 'type', width: 14 }, { header: 'Paróquia / Capela', key: 'name', width: 42 },
        { header: 'RA', key: 'region', width: 24 }, { header: 'Endereço', key: 'address', width: 48 },
        ...days.map((item) => ({ header: item.label, key: item.key, width: 22 })),
        { header: 'Instagram', key: 'instagram', width: 25 }, { header: 'Fonte utilizada', key: 'source', width: 25 },
        { header: 'Link da fonte', key: 'sourceUrl', width: 48 }, { header: 'Situação', key: 'status', width: 20 },
      ];
      visible.forEach((item) => sheet.addRow({
        type: item.communityType === 'parish' ? 'Paróquia' : 'Capela', name: item.communityName, region: item.region,
        address: item.address, ...Object.fromEntries(days.map((entry) => [entry.key, (item.weekdayMasses?.[entry.key] || []).join(' | ')])),
        instagram: item.instagramUsername ? `@${item.instagramUsername}` : '', source: sourceLabel(item.sourceType),
        sourceUrl: item.sourceUrl || '', status: countMasses(item) ? 'Horário localizado' : 'Pendente de confirmação',
      }));
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF172554' } };
      sheet.getRow(1).height = 28;
      sheet.eachRow((row, index) => {
        row.alignment = { vertical: 'top', wrapText: true };
        if (index > 1 && index % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      });
      sheet.autoFilter = { from: 'A1', to: 'N1' };
      const buffer = await workbook.xlsx.writeBuffer();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      link.download = 'horarios-missas-segunda-a-sabado-df.xlsx';
      link.click();
      URL.revokeObjectURL(link.href);
    } finally { setBusy(''); }
  }

  return <>
    <WeekdayScheduleDialog schedule={editing} onClose={() => setEditing(null)} />
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div><p className="eyebrow">Eventos Católicos · todo o Distrito Federal</p><h1 className="mt-2 text-3xl font-black">Missas durante a semana</h1><p className="mt-2 max-w-3xl text-sm text-muted-foreground">Horários regulares de segunda-feira a sábado. A pesquisa consulta primeiro o Instagram oficial já cadastrado e usa a Arquidiocese de Brasília quando o Instagram não comprovar o horário.</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={onBack}><Church />Eventos católicos</Button><Button variant="outline" onClick={onSunday}><CalendarDays />Missas dominicais</Button>{canManage && <Button variant="outline" disabled={busy === 'refresh' || auditInProgress} onClick={() => void refresh()}>{busy === 'refresh' || auditInProgress ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{auditInProgress ? 'Pesquisa em andamento' : 'Atualizar horários'}</Button>}<Button onClick={() => void exportXlsx()} disabled={busy === 'export'}>{busy === 'export' ? <LoaderCircle className="animate-spin" /> : <Download />}Exportar XLSX</Button></div>
    </div>
    {message && <p className="mt-4 text-sm font-semibold text-primary">{message}</p>}
    {auditRun && <p className="mt-2 text-xs text-muted-foreground">Pesquisa automática: {auditRun.status === 'running' ? 'em andamento' : auditRun.status === 'completed' ? 'concluída' : auditRun.status === 'completed_with_errors' ? 'concluída com pendências' : auditRun.status} · lotes {auditRun.completedBatches || 0}/{auditRun.totalBatches || 0} · {auditRun.verified || 0} locais com horário confirmado nesta execução.</p>}

    <section className="mt-6 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl border bg-card p-5"><p className="text-sm font-bold text-muted-foreground">Paróquias e capelas</p><b className="text-3xl">{allSchedules.length}</b></div><div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800"><p className="text-sm font-bold">Com horário localizado</p><b className="text-3xl">{verified}</b></div><div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900"><p className="text-sm font-bold">Pendentes de confirmação</p><b className="text-3xl">{allSchedules.length - verified}</b></div></section>

    <section className="mt-5 rounded-2xl border bg-card p-5 shadow-sm"><div className="grid gap-3 xl:grid-cols-[minmax(280px,1.5fr)_repeat(4,minmax(170px,.75fr))] xl:items-end">
      <label className="grid gap-2"><span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Pesquisar</span><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Paróquia, capela, RA ou endereço" /></div></label>
      <Filter label="Região Administrativa" value={region} onChange={setRegion} options={[['all', 'Todas as RAs'], ...regions.map((item) => [item, item])]} />
      <Filter label="Tipo" value={type} onChange={(value) => setType(value as typeof type)} options={[["all", "Paróquias e capelas"], ["parish", "Somente paróquias"], ["chapel", "Somente capelas"]]} />
      <Filter label="Dia" value={day} onChange={(value) => setDay(value as typeof day)} options={[["all", "Segunda a sábado"], ...days.map((item) => [item.key, item.label])]} />
      <Filter label="Situação" value={status} onChange={(value) => setStatus(value as typeof status)} options={[["all", "Todos"], ["verified", "Com horário"], ["pending", "Pendente"]]} />
    </div></section>

    <p className="mt-4 text-sm font-semibold text-muted-foreground">{visible.length} local(is) neste filtro.</p>
    <section className="mt-3 space-y-3">{visible.map((item) => {
      const found = countMasses(item) > 0;
      return <article key={item.id} className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-black">{item.communityName}</h2><Badge variant="outline">{item.communityType === 'parish' ? 'Paróquia' : 'Capela'}</Badge><Badge className={found ? 'bg-emerald-700' : 'bg-amber-600'}>{found ? 'Horário localizado' : 'Pendente'}</Badge></div><p className="mt-1 text-sm text-muted-foreground">{item.region} · {item.address || 'Endereço não informado'}</p>{item.parentParishName && <p className="mt-1 text-xs text-muted-foreground">Vinculada a {item.parentParishName}</p>}</div><div className="flex flex-wrap gap-2">{item.sourceUrl && <a className="inline-flex h-9 items-center gap-2 rounded-md border bg-background px-3 text-sm font-semibold hover:bg-muted" href={item.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />{sourceLabel(item.sourceType)}</a>}{canManage && <Button size="sm" variant="outline" onClick={() => setEditing(item)}><Pencil />Editar horários</Button>}</div></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">{days.map((entry) => { const times = item.weekdayMasses?.[entry.key] || []; return <div key={entry.key} className={`rounded-xl border p-3 ${times.length ? 'border-blue-200 bg-blue-50' : 'bg-muted/30'}`}><p className="text-xs font-black uppercase tracking-wide text-muted-foreground">{entry.label}</p>{times.length ? <div className="mt-2 flex flex-wrap gap-1.5">{times.map((time) => <Badge key={time} className="bg-blue-700">{time}</Badge>)}</div> : <p className="mt-2 text-xs text-muted-foreground">Sem horário publicado</p>}</div>; })}</div>
        {item.instagramUsername && <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><CheckCircle2 className="size-4 text-emerald-600" />Instagram cadastrado: @{item.instagramUsername}</p>}
      </article>;
    })}{!visible.length && <div className="rounded-2xl border border-dashed p-12 text-center text-sm text-muted-foreground">Nenhum local encontrado neste filtro.</div>}</section>
  </>;
}

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[][] }) {
  return <div className="grid gap-2"><Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</Label><Select value={value} onValueChange={(next) => onChange(next || options[0]?.[0] || '')}><SelectTrigger><SelectValue>{options.find(([key]) => key === value)?.[1] || value}</SelectValue></SelectTrigger><SelectContent>{options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent></Select></div>;
}

function WeekdayScheduleDialog({ schedule, onClose }: { schedule: Schedule | null; onClose: () => void }) {
  const [values, setValues] = useState<Record<DayKey, string>>({ monday: '', tuesday: '', wednesday: '', thursday: '', friday: '', saturday: '' });
  const [sourceUrl, setSourceUrl] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setValues(Object.fromEntries(days.map((day) => [day.key, (schedule?.weekdayMasses?.[day.key] || []).join(', ')])) as Record<DayKey, string>);
    setSourceUrl(schedule?.sourceUrl || '');
  }, [schedule]);
  async function save() {
    if (!schedule) return;
    setBusy(true);
    try {
      const weekdayMasses = Object.fromEntries(days.map((day) => [day.key, values[day.key].split(/[,;|]/).map((value) => value.trim()).filter(Boolean)]));
      await callMusic('saveWeekdayMassSchedule', { communityId: schedule.communityId || schedule.id, weekdayMasses, sourceUrl });
      onClose();
    } finally { setBusy(false); }
  }
  return <Dialog open={Boolean(schedule)} onOpenChange={(open) => !open && onClose()}><DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Horários durante a semana</DialogTitle><DialogDescription>{schedule?.communityName} · informe somente a grade regular, de segunda a sábado.</DialogDescription></DialogHeader><div className="grid gap-4 sm:grid-cols-2">{days.map((day) => <label key={day.key} className="grid gap-2"><Label>{day.label}</Label><Input value={values[day.key]} onChange={(event) => setValues((current) => ({ ...current, [day.key]: event.target.value }))} placeholder="07h00, 12h30, 19h00" /></label>)}</div><label className="grid gap-2"><Label>Link da fonte</Label><Input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="Instagram ou página da Arquidiocese" /></label><DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={busy} onClick={() => void save()}>{busy && <LoaderCircle className="animate-spin" />}Salvar</Button></DialogFooter></DialogContent></Dialog>;
}
