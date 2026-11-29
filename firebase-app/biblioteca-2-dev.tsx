import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { MultiSelect } from '@/components/patterns/multi-select';
import { ListPagination } from '@/components/list-pagination';
import { ChartFrame, Collection, EntityCard, SemanticBadge } from '@/components/patterns/data-display';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DashboardDisclosure } from '@/app/amendments-dashboard-disclosure';
import { AmendmentsConsultationHeader } from '@/app/amendments-consultation-header';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { ContextualLink, Disclosure, Field, Metric, OverlayBody, PageHeader, Provenance, StatusMessage, Surface, Toolbar } from '@/components/patterns/presentation';
import '../app/globals.css';
import '../app/biblioteca-2.css';
import '../app/amendments-dashboard.css';
import '../app/amendments-neural.css';

function Gallery() {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('gc-theme') === 'dark'; } catch { return false; }
  });
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  const [status, setStatus] = useState<'loading' | 'empty' | 'error' | 'partial' | 'success'>('empty');
  const [choice, setChoice] = useState('2026');
  const [years, setYears] = useState(['2026']);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  function toggleTheme() {
    setDark(!dark);
    try { localStorage.setItem('gc-theme', dark ? 'light' : 'dark'); } catch { /* Optional local preference. */ }
  }
  return <main className="b2" style={{ background: 'var(--b2-page)', minHeight: '100dvh', padding: 'clamp(18px, 4vw, 48px)', display: 'grid', gap: 28 }}>
    <PageHeader title="Biblioteca 2" description="Catálogo React local · dados fictícios · sem conexão a serviços" actions={<Button onClick={toggleTheme}>{dark ? 'Névoa azul' : 'Azul ardósia'}</Button>} />
    <div className="amendments-prototype amendments-neural" style={{ background: 'transparent', minHeight: 0, padding: 0 }}><AmendmentsConsultationHeader name="Parlamentar fictício" year={2026} /><DashboardDisclosure section="panorama" title="Panorama demonstrativo" subtitle="Expansão compartilhada com o dashboard" open={expanded} onToggle={() => setExpanded(!expanded)}><p>Conteúdo fictício. Abrir esta expansão não inicia consulta ou envio.</p></DashboardDisclosure></div>
    <Surface><Toolbar><Field label="Pesquisar" help="Digite ao menos duas letras para buscar."><Input placeholder="Número ou programa" /></Field><Field label="Campo com erro" error="Informe um nome para continuar."><Input defaultValue="" /></Field><Button disabled>Indisponível</Button><Button aria-busy="true">Salvando…</Button></Toolbar></Surface>
    <Surface><h2 className="text-xl font-bold mb-4">Ações e escolhas</h2><Toolbar><Button>Salvar planejamento</Button><Button variant="outline">Cancelar</Button><Button variant="destructive">Excluir exemplo</Button><ContextualLink href="#evidence">Ver fonte e limites</ContextualLink></Toolbar><div className="grid gap-5 mt-6 sm:grid-cols-2"><Field label="Anotação" help="Exemplo sintético, sem gravação."><Textarea placeholder="Registre o contexto da equipe." /></Field><div className="grid gap-3"><label className="b2-choice"><Checkbox defaultChecked /> Incluir indicadores</label><label className="b2-choice"><Switch /> Receber atualizações</label><RadioGroup defaultValue="all" aria-label="Recorte"><label className="b2-choice"><RadioGroupItem value="all" /> Todos os exercícios</label><label className="b2-choice"><RadioGroupItem value="one" /> Apenas o selecionado</label></RadioGroup></div></div><div className="mt-6"><Select value={choice} onValueChange={value => setChoice(value || '2026')}><SelectTrigger aria-label="Exercício"><SelectValue /></SelectTrigger><SelectContent className="b2"><SelectItem value="2026">2026</SelectItem><SelectItem value="2025">2025</SelectItem></SelectContent></Select></div></Surface>
    <Surface><h2 className="text-xl font-bold mb-4">Seleção múltipla</h2><MultiSelect label="Exercícios incluídos" value={years} onValueChange={setYears} options={[{ value: '2026', label: '2026' }, { value: '2025', label: '2025' }, { value: '2024', label: '2024', disabled: true }]} /><p className="b2-helper mt-3">Seleção atual: {years.join(', ') || 'nenhuma'}</p></Surface>
    <Surface><h2 className="text-xl font-bold mb-4">Navegação de conjunto</h2><ListPagination page={page} total={23} label="registros fictícios" onPageChange={setPage} /></Surface>
    <Surface><div className="grid gap-6 sm:grid-cols-3"><Metric label="Valor confirmado" value="R$ 0,00" context="Zero publicado pela fonte fictícia" /><Metric label="Valor ausente" value="Não informado" context="A fonte não confirmou este valor" /><Metric label="Cobertura" value="Parcial" context="Parte das fontes não respondeu" /></div></Surface>
    <Collection><EntityCard title="Programa fictício de atenção primária" status={<SemanticBadge tone="info">Em análise</SemanticBadge>} facts={<p className="b2-helper">O estado da proposta não confirma pagamento.</p>} actions={<Button variant="outline">Ver registro</Button>} /><EntityCard title="Emenda fictícia sem confirmação financeira" status={<SemanticBadge>Não informado</SemanticBadge>} facts={<p className="b2-helper">A fonte não confirmou este valor no recorte.</p>} /></Collection>
    <Surface><ChartFrame title="Etapas financeiras independentes" description="Valores demonstrativos em reais; cada barra usa a mesma escala." legend="Dotação: azul · empenhado: violeta · pago: verde" data={<Table><TableHeader><TableRow><TableHead>Métrica</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader><TableBody>{[['Dotação', 'R$ 600.000,00'], ['Empenhado', 'R$ 300.000,00'], ['Pago', 'R$ 0,00']].map(([label, value]) => <TableRow key={label}><TableCell>{label}</TableCell><TableCell className="text-right">{value}</TableCell></TableRow>)}</TableBody></Table>}><div className="grid gap-4" aria-label="Comparação demonstrativa de etapas financeiras">{[{ key: 'dotacao', label: 'Dotação', value: 600000, color: '#0963c7' }, { key: 'empenhado', label: 'Empenhado', value: 300000, color: '#8565c5' }, { key: 'pago', label: 'Pago', value: 0, color: '#15936c' }].map(item => <div key={item.key}><p className="b2-helper">{item.label}: {item.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p><div style={{ width: `${item.value / 6000}%`, height: 16, background: item.color, borderRadius: 8 }} /></div>)}</div></ChartFrame></Surface>
    <Surface><Toolbar>{(['loading', 'empty', 'error', 'partial', 'success'] as const).map(kind => <Button key={kind} variant="outline" aria-pressed={status === kind} onClick={() => setStatus(kind)}>{({ loading: 'Carregando', empty: 'Vazio', error: 'Erro', partial: 'Parcial', success: 'Sucesso' })[kind]}</Button>)}</Toolbar><div className="mt-6"><StatusMessage kind={status} title={status === 'loading' ? 'Consultando novas informações' : status === 'error' ? 'Não foi possível atualizar' : status === 'partial' ? 'Parte das fontes não respondeu' : status === 'success' ? 'Planejamento salvo' : 'Nenhuma emenda neste recorte'}>Exemplo fictício de estado. Valores ausentes continuam distintos de zero.</StatusMessage></div></Surface>
    <Surface><Disclosure title="Ver evidências e limites"><div id="evidence"><Provenance source="Fonte demonstrativa" published="28/11/2026" consulted="28/11/2026, 12:00">Os exemplos não representam execução financeira real.</Provenance></div></Disclosure><div className="mt-6"><Dialog><DialogTrigger render={<Button variant="outline" />}>Abrir diálogo de leitura</DialogTrigger><DialogContent className="b2"><DialogHeader><DialogTitle>Quem está cadastrado neste CNPJ?</DialogTitle><DialogDescription>Cadastro demonstrativo para conferir leitura e foco.</DialogDescription></DialogHeader><OverlayBody><p>Fundo Municipal Fictício</p><Provenance source="Fonte demonstrativa">O conteúdo longo deve rolar dentro do corpo. O título e a ação de fechar permanecem acessíveis.</Provenance>{Array.from({ length: 8 }, (_, i) => <p key={i} className="b2-helper my-4">Registro fictício {i + 1}. Não há consulta externa neste catálogo.</p>)}</OverlayBody><DialogFooter showCloseButton /></DialogContent></Dialog></div></Surface>
  </main>;
}

const root = createRoot(document.getElementById('root')!);
root.render(<Gallery />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
