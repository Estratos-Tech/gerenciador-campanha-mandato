"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Search,
  Camera,
  Megaphone,
  Mic,
  History,
  Compass,
  Sparkles,
  Download,
  Phone,
  MapPin,
  Send,
} from "lucide-react";
import { LIDERANCAS_DATA, TERRITORIOS_DATA, formatBRL } from "@/lib/mockData";
import { useMandato } from "@/components/MandatoProvider";
import {
  AvatarInitials,
  Badge,
  CursorCard,
  GlassPanel,
  Modal,
  PageHeader,
} from "@/components/ui/SpatialPrimitives";

export function DiretorioLiderancasView() {
  const [search, setSearch] = useState("");
  const list = LIDERANCAS_DATA.filter(
    (l) =>
      l.nome.toLowerCase().includes(search.toLowerCase()) ||
      l.municipio.toLowerCase().includes(search.toLowerCase()) ||
      l.cargo.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Rede Territorial & Relacionamento"
        title="Diretório de Lideranças"
        description="Prefeitos, vereadores, provedores hospitalares e lideranças comunitárias articuladas ao mandato."
        actions={
          <div className="flex gap-2">
            <Link href="/cartao-qr-assessor" className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant atomic-border text-label-sm">
              Cartão QR Assessor
            </Link>
            <Link href="/cadastro-lideranca" className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn">
              <UserPlus className="w-4 h-4" />
              Nova Liderança
            </Link>
          </div>
        }
      />

      <GlassPanel className="p-gutter-md flex items-center gap-3">
        <Search className="w-4 h-4 text-light-outline" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, município ou cargo..."
          className="flex-1 bg-transparent text-body-sm focus:outline-none"
        />
      </GlassPanel>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
        {list.map((lid) => (
          <CursorCard key={lid.id} className="p-gutter-lg flex flex-col justify-between gap-4">
            <div className="flex items-start gap-3">
              <AvatarInitials name={lid.nome} size="lg" tone="primary" />
              <div className="min-w-0">
                <Badge tone={lid.status.includes("Prioritário") ? "secondary" : "primary"}>
                  {lid.status}
                </Badge>
                <h2 className="font-headline text-title-md mt-1 truncate">{lid.nome}</h2>
                <p className="text-body-sm text-light-on-surface-variant truncate">{lid.cargo}</p>
              </div>
            </div>
            <div className="text-body-sm text-light-on-surface-variant flex flex-col gap-1 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {lid.municipio}</span>
              <span className="flex items-center gap-1.5 tabular-nums"><Phone className="w-3.5 h-3.5" /> {lid.telefone}</span>
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-label-sm text-light-outline">{lid.demandasAbertas} demandas ativas</span>
              <Link
                href="/perfil-lideranca"
                className="px-3 py-1 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container text-label-sm"
              >
                Abrir Perfil
              </Link>
            </div>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function CadastroLiderancaView() {
  const { showToast } = useMandato();
  const [nome, setNome] = useState("");
  const [cargo, setCargo] = useState("Vereador(a)");
  const [municipio, setMunicipio] = useState("Campinas — SP");

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    showToast(`Liderança "${nome}" adicionada ao diretório territorial.`, "success");
    setNome("");
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Expansão da Base Territorial"
        title="Cadastro de Liderança"
        description="Registre lideranças municipais com vínculo regional, segmento e histórico de articulação."
      />
      <GlassPanel className="p-gutter-lg max-w-2xl">
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-light-on-surface-variant">Nome Completo</label>
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: José Roberto Tavares"
              className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Cargo / Função</label>
              <input
                type="text"
                value={cargo}
                onChange={(e) => setCargo(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Município</label>
              <input
                type="text"
                value={municipio}
                onChange={(e) => setMunicipio(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Link href="/diretorio-liderancas" className="px-4 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm">
              Cancelar
            </Link>
            <button type="submit" className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn">
              Salvar Liderança
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
}

export function PerfilLiderancaView() {
  const lid = LIDERANCAS_DATA[0];
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Ficha Completa de Relacionamento"
        title={lid.nome}
        description={`${lid.cargo} • ${lid.municipio} • ${lid.votosBase}`}
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
        <CursorCard className="lg:col-span-4 p-gutter-lg flex flex-col items-center text-center gap-3">
          <AvatarInitials name={lid.nome} size="xl" tone="primary" />
          <Badge tone="secondary">{lid.status}</Badge>
          <p className="text-body-sm text-light-on-surface-variant">
            Último contato registrado: {lid.ultimoContato}
          </p>
          <p className="font-mono text-mono-sm">{lid.telefone}</p>
        </CursorCard>

        <GlassPanel className="lg:col-span-8 p-gutter-lg flex flex-col gap-3">
          <h2 className="font-headline text-title-md">Histórico de Demandas e Entregas</h2>
          {[
            { ref: "EM-2026-0412", desc: "Custeio Santa Casa de Campinas (R$ 1,80M)", status: "Em execução" },
            { ref: "EM-2026-0274", desc: "Recapeamento Corredor Sul (R$ 3,20M)", status: "Pago 100%" },
            { ref: "Agenda 12/12", desc: "Fórum Regional de Saúde Confirmado", status: "Presença confirmada" },
          ].map((h) => (
            <div key={h.ref} className="p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 flex items-center justify-between">
              <div>
                <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">{h.ref}</span>
                <p className="text-body-sm font-medium">{h.desc}</p>
              </div>
              <Badge tone="secondary">{h.status}</Badge>
            </div>
          ))}
        </GlassPanel>
      </div>
    </div>
  );
}

export function AcervoFotosView() {
  const [filterEvent, setFilterEvent] = useState("Todos");
  const [selectedFoto, setSelectedFoto] = useState<{ title: string; evento: string; data: string; gradient: string } | null>(null);

  const fotos = [
    { id: 1, title: "Abertura Fórum Regional de Saúde", evento: "Campinas", data: "12/12/2026", pessoas: "Dep. Elena Vance, Pref. Carlos Mendes", gradient: "from-[#0A2A72] to-[#1D4ED8]" },
    { id: 2, title: "Vistoria Obras Pavimentação Bairro Esperança", evento: "Sorocaba", data: "02/12/2026", pessoas: "Dep. Elena Vance, Marcos Aurélio", gradient: "from-[#047857] to-[#0D172B]" },
    { id: 3, title: "Sessão CCJC — Relatoria Telemedicina", evento: "Brasília", data: "28/11/2026", pessoas: "Dep. Elena Vance", gradient: "from-[#1E355B] to-[#3B82F6]" },
    { id: 4, title: "Encontro Santa Casa & Diretoria Clínica", evento: "Campinas", data: "21/11/2026", pessoas: "Dr. Ricardo Silveira, Dep. Elena Vance", gradient: "from-[#071E52] to-[#059669]" },
  ].filter((f) => filterEvent === "Todos" || f.evento === filterEvent);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Banco de Imagens Institucional"
        title="Acervo de Fotos do Mandato"
        description="Registros oficiais organizados por cidade, evento e lideranças marcadas."
        actions={
          <div className="flex gap-2">
            {["Todos", "Campinas", "Sorocaba", "Brasília"].map((ev) => (
              <button
                key={ev}
                type="button"
                onClick={() => setFilterEvent(ev)}
                className={
                  filterEvent === ev
                    ? "px-3 py-1 rounded-full prime-gradient text-light-on-primary text-label-sm"
                    : "px-3 py-1 rounded-full bg-light-surface dark:bg-dark-surface atomic-border text-label-sm"
                }
              >
                {ev}
              </button>
            ))}
          </div>
        }
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {fotos.map((f) => (
          <CursorCard key={f.id} className="overflow-hidden flex flex-col">
            <button
              type="button"
              onClick={() => setSelectedFoto(f)}
              className={`h-44 w-full bg-gradient-to-br ${f.gradient} text-white p-4 flex flex-col justify-between text-left hover:opacity-95 transition-opacity`}
            >
              <div className="flex justify-between items-center w-full">
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[11px]">{f.evento}</span>
                <Camera className="w-4 h-4 opacity-80" />
              </div>
              <span className="font-headline text-title-md">{f.title}</span>
            </button>
            <div className="p-3 text-body-sm">
              <p className="text-[12px] text-light-on-surface-variant">{f.pessoas}</p>
              <span className="font-mono text-[11px] text-light-outline">{f.data}</span>
            </div>
          </CursorCard>
        ))}
      </div>

      <Modal open={!!selectedFoto} onClose={() => setSelectedFoto(null)} title={selectedFoto?.title ?? ""}>
        {selectedFoto && (
          <div className={`h-64 rounded-md bg-gradient-to-br ${selectedFoto.gradient} text-white p-6 flex flex-col justify-end`}>
            <span className="text-label-sm uppercase opacity-80">{selectedFoto.evento} • {selectedFoto.data}</span>
            <h3 className="font-headline text-headline-md mt-1">{selectedFoto.title}</h3>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function ComunicacaoSegmentadaView() {
  const { showToast } = useMandato();
  const [canal, setCanal] = useState("WhatsApp Institucional");
  const [regiao, setRegiao] = useState("RMC Campinas (1.420 contatos)");
  const [mensagem, setMensagem] = useState(
    "Prestação de Contas: Confirmado o repasse de R$ 1,80M para custeio e equipamentos da Santa Casa de Campinas. Confira os detalhes no portal do mandato."
  );

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    showToast(`Campanha "${canal}" agendada para ${regiao}.`, "success");
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Disparos & Prestação de Contas Regional"
        title="Comunicação Segmentada"
        description="Envie atualizações sobre emendas pagas e convites de eventos filtrados por território e perfil."
      />
      <GlassPanel className="p-gutter-lg max-w-3xl">
        <form onSubmit={handleSend} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Canal</label>
              <select
                value={canal}
                onChange={(e) => setCanal(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
              >
                <option>WhatsApp Institucional</option>
                <option>E-mail Newsletter Regional</option>
                <option>SMS Informativo</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Segmento Territorial</label>
              <select
                value={regiao}
                onChange={(e) => setRegiao(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
              >
                <option>RMC Campinas (1.420 contatos)</option>
                <option>Nordeste Paulista — Ribeirão (980 contatos)</option>
                <option>RMS Sorocaba (760 contatos)</option>
                <option>Lideranças e Prefeitos (84 contatos)</option>
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-light-on-surface-variant">Conteúdo da Mensagem</label>
            <textarea
              rows={4}
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
              className="p-3 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
            />
          </div>
          <div className="flex justify-end">
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn">
              <Send className="w-4 h-4" />
              Agendar Disparo Segmentado
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
}

export function ResumoTerritorialDiscursoView() {
  const { showToast } = useMandato();
  const [cidade, setCidade] = useState(TERRITORIOS_DATA[0].nome);
  const [speech, setSpeech] = useState(
    "Povo de Campinas e região: reafirmamos hoje nosso compromisso com a saúde pública através de R$ 5,00M em recursos destinados, incluindo R$ 1,80M para a Santa Casa e R$ 3,20M já liquidados em infraestrutura viária."
  );
  const [loading, setLoading] = useState(false);

  const info = TERRITORIOS_DATA.find((t) => t.nome === cidade) ?? TERRITORIOS_DATA[0];

  async function generateSpeech() {
    setLoading(true);
    try {
      const res = await fetch("/api/ai/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Escreva um roteiro curto de discurso parlamentar (3 parágrafos objetivos) para a Dep. Elena Vance em ${info.nome} (${info.uf}), citando ${info.votos2026.toLocaleString("pt-BR")} votos recebidos e ${formatBRL(info.emendasTotal)} destinados em emendas.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Não foi possível gerar discurso com Gemini.", "warning");
      } else {
        setSpeech(data.text);
        showToast(`Discurso para ${info.nome} atualizado.`, "success");
      }
    } catch {
      showToast("Erro de rede ao consultar IA.", "warning");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Briefing de Tribuna & Visita Regional"
        title="Resumo Territorial e Gerador de Discurso"
        description="Consolide entregas locais verificadas no SIOP/TSE e gere roteiros objetivos para pronunciamentos."
        actions={
          <select
            value={cidade}
            onChange={(e) => setCidade(e.target.value)}
            className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
          >
            {TERRITORIOS_DATA.map((t) => (
              <option key={t.nome}>{t.nome}</option>
            ))}
          </select>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
        <CursorCard className="lg:col-span-4 p-gutter-lg flex flex-col gap-3">
          <h2 className="font-headline text-title-md">Dossiê {info.nome}</h2>
          <div className="text-body-sm flex flex-col gap-2">
            <div className="flex justify-between"><span>Região:</span><strong>{info.regiao}</strong></div>
            <div className="flex justify-between"><span>Votos TSE:</span><strong className="tabular-nums">{info.votos2026.toLocaleString("pt-BR")}</strong></div>
            <div className="flex justify-between"><span>Emendas:</span><strong className="tabular-nums text-light-secondary dark:text-dark-secondary">{formatBRL(info.emendasTotal)}</strong></div>
            <div className="flex justify-between"><span>Lideranças:</span><strong className="tabular-nums">{info.liderancas}</strong></div>
          </div>
          <button
            type="button"
            onClick={generateSpeech}
            disabled={loading}
            className="mt-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? "Gerando com IA..." : "Gerar Roteiro com IA"}
          </button>
        </CursorCard>

        <GlassPanel className="lg:col-span-8 p-gutter-lg flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md flex items-center gap-2">
              <Mic className="w-4 h-4 text-light-primary dark:text-dark-primary" /> Roteiro de Fala
            </h2>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(speech);
                showToast("Discurso copiado para a área de transferência.", "success");
              }}
              className="px-3 py-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
            >
              Copiar Texto
            </button>
          </div>
          <textarea
            rows={8}
            value={speech}
            onChange={(e) => setSpeech(e.target.value)}
            className="w-full p-4 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-md leading-relaxed"
          />
        </GlassPanel>
      </div>
    </div>
  );
}

export function RetrospectivaRelatoriosView() {
  const { showToast } = useMandato();
  const reports = [
    { titulo: "Prestação de Contas Anual 2026 — Saúde & Hospitais", formato: "PDF Executivo • 18 páginas", status: "Pronto" },
    { titulo: "Balanço Regional RMC Campinas & Sorocaba", formato: "PDF + Infográficos", status: "Pronto" },
    { titulo: "Relatório de Produção Legislativa (PLs & Relatorias)", formato: "PDF Câmara dos Deputados", status: "Pronto" },
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Prestação de Contas Institucional"
        title="Retrospectiva e Relatórios"
        description="Cadernos consolidados de entregas orçamentárias e atuação parlamentar prontos para divulgação."
      />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        {reports.map((rep) => (
          <CursorCard key={rep.titulo} className="p-gutter-lg flex flex-col justify-between gap-4">
            <div>
              <History className="w-5 h-5 text-light-primary dark:text-dark-primary mb-2" />
              <h2 className="font-headline text-title-md">{rep.titulo}</h2>
              <p className="text-body-sm text-light-outline mt-1">{rep.formato}</p>
            </div>
            <button
              type="button"
              onClick={() => showToast(`Download iniciado: ${rep.titulo}.`, "success")}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
            >
              <Download className="w-4 h-4" />
              Baixar Relatório
            </button>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function EstrategiasView() {
  const { showToast } = useMandato();
  const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function runStrategyAi() {
    setLoading(true);
    try {
      const res = await fetch("/api/ai/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Sugira 3 ações estratégicas de curto prazo combinando destravamento de emendas em Ribeirão Preto/Campinas e agendas com prefeitos.",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Configure GEMINI_API_KEY para sugestões dinâmicas.", "warning");
      } else {
        setAiSuggestion(data.text);
      }
    } catch {
      showToast("Erro ao consultar serviço de estratégia.", "warning");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Inteligência Decisória"
        title="Estratégias do Mandato"
        description="Priorização territorial combinando potencial eleitoral, execução orçamentária pendente e capilaridade de lideranças."
        actions={
          <button
            type="button"
            onClick={runStrategyAi}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? "Analisando..." : "Gerar Plano com IA"}
          </button>
        }
      />

      {aiSuggestion && (
        <GlassPanel className="p-gutter-lg border-l-4 border-l-light-primary">
          <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">
            Recomendação AI Mandato Coach
          </span>
          <p className="text-body-sm mt-1 whitespace-pre-wrap">{aiSuggestion}</p>
        </GlassPanel>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        {[
          { polo: "Nordeste Paulista (Ribeirão Preto)", meta: "Destravar R$ 2,80M Hospital Regional", impacto: "+31% retenção regional", prio: "Crítica" },
          { polo: "RMC Campinas", meta: "Entrega Santa Casa + Visita a 4 UBS", impacto: "Consolidação de 31,4k votos", prio: "Alta" },
          { polo: "Alta Mogiana (Franca)", meta: "Regularizar CAUC Consórcio em 9 dias", impacto: "Evita perda de R$ 1,65M", prio: "Crítica" },
        ].map((st) => (
          <CursorCard key={st.polo} className="p-gutter-lg flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Compass className="w-5 h-5 text-light-primary dark:text-dark-primary" />
              <Badge tone={st.prio === "Crítica" ? "error" : "tertiary"}>{st.prio}</Badge>
            </div>
            <h2 className="font-headline text-title-md">{st.polo}</h2>
            <p className="text-body-sm">{st.meta}</p>
            <span className="text-label-sm text-light-secondary dark:text-dark-secondary">{st.impacto}</span>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}
