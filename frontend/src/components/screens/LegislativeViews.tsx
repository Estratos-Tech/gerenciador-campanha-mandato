"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Scale, Plus, Eye, Lightbulb, Bell, CheckCircle2, FileText } from "lucide-react";
import { PROPOSICOES_DATA } from "@/lib/mockData";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, CursorCard, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";

export function ProducaoLegislativaView() {
  const [roleFilter, setRoleFilter] = useState("Todos");
  const list = PROPOSICOES_DATA.filter(
    (p) => roleFilter === "Todos" || p.papel === roleFilter
  );

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Câmara dos Deputados • Dados Abertos"
        title="Produção Legislativa"
        description="Projetos de Lei, PECs, relatorias e requerimentos de autoria ou coautoria da Dep. Elena Vance."
        actions={
          <Link
            href="/cadastro-proposicao"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
          >
            <Plus className="w-4 h-4" />
            Nova Proposição
          </Link>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-gutter-md">
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Matérias Protocoladas</span>
          <p className="font-display text-display-lg tabular-nums mt-1">42</p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">Relatorias Ativas</span>
          <p className="font-display text-display-lg text-light-primary dark:text-dark-primary tabular-nums mt-1">
            7
          </p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-secondary dark:text-dark-secondary">Aprovadas em Comissão</span>
          <p className="font-display text-display-lg text-light-secondary dark:text-dark-secondary tabular-nums mt-1">
            11
          </p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Presença em Plenário</span>
          <p className="font-display text-display-lg tabular-nums mt-1">98,4%</p>
        </CursorCard>
      </div>

      <div className="flex flex-wrap gap-2">
        {["Todos", "Autora Principal", "Relatora", "Coautora"].map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => setRoleFilter(role)}
            className={
              roleFilter === role
                ? "px-3.5 py-1.5 rounded-full prime-gradient text-light-on-primary text-label-sm"
                : "px-3.5 py-1.5 rounded-full bg-light-surface dark:bg-dark-surface atomic-border text-label-sm"
            }
          >
            {role}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        {list.map((prop) => (
          <CursorCard key={prop.numero} className="p-gutter-lg flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-light-primary dark:text-dark-primary" />
                <span className="font-mono text-title-md font-bold text-light-primary dark:text-dark-primary">
                  {prop.numero}
                </span>
                <Badge tone="neutral">{prop.papel}</Badge>
                <Badge tone={prop.urgencia ? "error" : "secondary"}>{prop.situacao}</Badge>
              </div>
              <span className="text-label-sm text-light-outline">{prop.tema}</span>
            </div>
            <p className="text-body-md font-medium">{prop.ementa}</p>
            <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap justify-between gap-2 text-body-sm text-light-on-surface-variant">
              <span>{prop.ultimaMov}</span>
              <Link href="/monitoramento-legislativo" className="text-light-primary dark:text-dark-primary hover:underline">
                Acompanhar tramitação →
              </Link>
            </div>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function CadastroProposicaoView() {
  const { showToast } = useMandato();
  const [tipo, setTipo] = useState("Projeto de Lei (PL)");
  const [titulo, setTitulo] = useState("");
  const [ementa, setEmenta] = useState("");
  const [area, setArea] = useState("Saúde Pública");

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    showToast(`Proposição "${titulo || tipo}" registrada na fila de protocolo legislativo.`, "success");
    setTitulo("");
    setEmenta("");
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Elaboração Legislativa"
        title="Cadastro de Proposição"
        description="Estruture minutas de PL, PEC, PLP ou Requerimentos com justificativa e vinculação territorial."
      />

      <GlassPanel className="p-gutter-lg max-w-3xl">
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Espécie Normativa</label>
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
              >
                <option>Projeto de Lei (PL)</option>
                <option>Projeto de Lei Complementar (PLP)</option>
                <option>Proposta de Emenda à Constituição (PEC)</option>
                <option>Requerimento de Informação (RIC)</option>
                <option>Indicação ao Executivo (INC)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-on-surface-variant">Comissão / Eixo Temático</label>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
              >
                <option>Saúde Pública</option>
                <option>Educação e Inovação</option>
                <option>Desenvolvimento Urbano</option>
                <option>Segurança Hídrica e Agricultura</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-light-on-surface-variant">Título Curto de Trabalho</label>
            <input
              type="text"
              required
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex.: Política de Prontuário Unificado em Consórcios Regionais"
              className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-light-on-surface-variant">Ementa Oficial</label>
            <textarea
              rows={4}
              required
              value={ementa}
              onChange={(e) => setEmenta(e.target.value)}
              placeholder="Dispõe sobre..."
              className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Link
              href="/producao-legislativa"
              className="px-4 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
            >
              Cancelar
            </Link>
            <button
              type="submit"
              className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              Salvar Minuta e Enviar à Consultoria
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
}

export function MonitoramentoLegislativoView() {
  const { showToast } = useMandato();
  const [tracked, setTracked] = useState([
    { code: "PL 1842/2026", comissao: "CCJC", pauta: "Amanhã • 10h00", risco: "Favorável", alertaAtivo: true },
    { code: "PLP 112/2025", comissao: "CFT (Finanças e Tributação)", pauta: "11/12/2026 • 14h30", risco: "Emendas pendentes", alertaAtivo: true },
    { code: "PEC 34/2025", comissao: "Comissão Especial Drenagem", pauta: "16/12/2026 • 09h30", risco: "Audiência confirmada", alertaAtivo: false },
  ]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Radar de Comissões & Plenário"
        title="Monitoramento Legislativo"
        description="Alertas em tempo real sobre inclusão em ordem do dia, designação de relatoria e prazos de emendamento."
      />
      <div className="flex flex-col gap-3">
        {tracked.map((t) => (
          <CursorCard key={t.code} className="p-gutter-lg flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Eye className="w-5 h-5 text-light-primary dark:text-dark-primary mt-0.5" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-title-md">{t.code}</span>
                  <Badge tone="primary">{t.comissao}</Badge>
                  <Badge tone={t.risco.includes("pendentes") ? "tertiary" : "secondary"}>{t.risco}</Badge>
                </div>
                <p className="text-body-sm text-light-on-surface-variant mt-1">Sessão: {t.pauta}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTracked((prev) =>
                  prev.map((item) => (item.code === t.code ? { ...item, alertaAtivo: !item.alertaAtivo } : item))
                );
                showToast(`Notificação de plenário para ${t.code} atualizada.`, "info");
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
            >
              <Bell className="w-3.5 h-3.5" />
              {t.alertaAtivo ? "Radar Ativo" : "Ativar Radar"}
            </button>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function PropostasView() {
  const { showToast } = useMandato();
  const [propostas, setPropostas] = useState([
    { id: 1, origem: "Prefeitura de Campinas", titulo: "Isenção de PIS/COFINS para ambulâncias adquiridas via consórcio", votosApoio: 14, status: "Em Análise Técnica" },
    { id: 2, origem: "Associação Comercial de Ribeirão Preto", titulo: "Linha de crédito verde para modernização de agronegócio familiar", votosApoio: 9, status: "Minuta Pronta" },
    { id: 3, origem: "Fórum de Diretores Escolares (Sorocaba)", titulo: "Inclusão de laboratório maker no currículo do ensino integral", votosApoio: 19, status: "Priorizada" },
  ]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Escuta Territorial → Lei"
        title="Banco de Propostas Legislativas"
        description="Sugestões legislativas enviadas por prefeitos, vereadores e entidades para conversão em projetos de lei."
      />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        {propostas.map((p) => (
          <CursorCard key={p.id} className="p-gutter-lg flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Lightbulb className="w-4 h-4 text-light-tertiary dark:text-dark-tertiary" />
                <Badge tone={p.status === "Priorizada" ? "secondary" : "primary"}>{p.status}</Badge>
              </div>
              <span className="text-label-sm text-light-outline">{p.origem}</span>
              <h2 className="font-headline text-title-md">{p.titulo}</h2>
            </div>
            <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <span className="text-label-sm tabular-nums">{p.votosApoio} prefeituras apoiam</span>
              <button
                type="button"
                onClick={() => {
                  setPropostas((prev) =>
                    prev.map((x) => (x.id === p.id ? { ...x, status: "Convertida em PL" } : x))
                  );
                  showToast("Proposta enviada para redação oficial de Projeto de Lei.", "success");
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded prime-gradient text-light-on-primary text-label-sm"
              >
                <FileText className="w-3.5 h-3.5" />
                Gerar PL
              </button>
            </div>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}
