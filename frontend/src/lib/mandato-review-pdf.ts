import { jsPDF } from "jspdf";

const MARGIN_TOP = 30; // 3 cm
const MARGIN_LEFT = 30; // 3 cm
const MARGIN_RIGHT = 20; // 2 cm
const MARGIN_BOTTOM = 20; // 2 cm
const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT; // 160 mm
const MAX_Y = PAGE_HEIGHT - MARGIN_BOTTOM;

const NAVY: [number, number, number] = [10, 42, 114];
const SLATE_BODY: [number, number, number] = [42, 52, 71];
const SLATE_MUTED: [number, number, number] = [90, 107, 137];
const BORDER_LIGHT: [number, number, number] = [220, 228, 243];

export function generateApplicationReviewPdf(): Uint8Array {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  let y = MARGIN_TOP;

  function ensureSpace(neededMm: number) {
    if (y + neededMm > MAX_Y) {
      doc.addPage();
      y = MARGIN_TOP;
    }
  }

  function addCover() {
    // Capa ABNT NBR 14724
    doc.setFont("times", "bold");
    doc.setFontSize(14);
    doc.setTextColor(...NAVY);
    doc.text("MANDATO PRIME — SISTEMA DE GESTÃO PARLAMENTAR", MARGIN_LEFT, y, { maxWidth: CONTENT_WIDTH });
    y += 15;

    doc.setFontSize(18);
    doc.text("PLANO DE REVISÃO COMPLETA E JORNADAS DE USUÁRIO POR PERSONA", MARGIN_LEFT, y, { maxWidth: CONTENT_WIDTH });
    y += 40;

    doc.setFont("times", "normal");
    doc.setFontSize(11);
    doc.setTextColor(...SLATE_BODY);
    doc.text("Documento técnico e institucional detalhando a arquitetura, o fluxo operacional em todas as 50 telas, e o mapeamento de interações para cada persona do Gabinete 412.", MARGIN_LEFT, y, { maxWidth: CONTENT_WIDTH });
    y += 80;

    doc.setFont("times", "bold");
    doc.text("Brasília — DF", MARGIN_LEFT, y);
    y += 6;
    doc.setFont("times", "normal");
    doc.text("Dezembro de 2026", MARGIN_LEFT, y);

    doc.addPage();
    y = MARGIN_TOP;
  }

  function addSectionTitle(num: string, title: string) {
    ensureSpace(16);
    y += 4;

    doc.setFillColor(...NAVY);
    doc.roundedRect(MARGIN_LEFT, y - 4, 8, 5.2, 1, 1, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(num.padStart(2, "0"), MARGIN_LEFT + 4, y - 0.5, { align: "center" });

    doc.setFont("times", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...NAVY);
    doc.text(title.toUpperCase(), MARGIN_LEFT + 10.5, y);

    y += 2;
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_LEFT, y, MARGIN_LEFT + CONTENT_WIDTH, y);
    y += 6;
  }

  function addParagraph(text: string) {
    doc.setFont("times", "normal");
    doc.setFontSize(11);
    doc.setTextColor(...SLATE_BODY);
    const lines = doc.splitTextToSize(`     ${text}`, CONTENT_WIDTH);
    for (const line of lines) {
      ensureSpace(6);
      doc.text(line, MARGIN_LEFT, y);
      y += 5.5;
    }
    y += 2;
  }

  function addSubheading(text: string) {
    ensureSpace(10);
    y += 2;
    doc.setFont("times", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...NAVY);
    doc.text(text, MARGIN_LEFT, y);
    y += 5;
  }

  // 1. Capa
  addCover();

  // 2. Sumário / Introdução
  addSectionTitle("1", "Visão Geral e Escopo da Plataforma");
  addParagraph("O Mandato Prime é a plataforma definitiva de inteligência e gestão parlamentar, desenvolvida para integrar o controle orçamentário de emendas LOA, a produção legislativa, a articulação política territorial e a governança administrativa do Gabinete 412.");
  addParagraph("A plataforma abrange 50 telas distribuídas em 5 macroáreas principais: Orçamento & Financeiro, Legislativo, Atuação Política & Território, Gestão do Gabinete e Sistema Superadmin.");

  // 3. Personas
  addSectionTitle("2", "As 6 Personas do Mandato Prime");
  addParagraph("Para garantir fluxos de trabalho fluidos e aderentes às reais necessidades do mandato, o sistema opera com base em 6 personas fundamentadas:");

  addSubheading("1. Deputada Federal Elena Vance (Titular do Mandato)");
  addParagraph("Foco em alta governança, tomada de decisão estratégica, prestação de contas e presença política no território.");

  addSubheading("2. Carlos Eduardo (Chefe de Gabinete — Admin)");
  addParagraph("Gestor operacional responsável pela equipe, distribuição de tarefas, segurança de dados e conformidade orçamentária.");

  addSubheading("3. Mariana Santos (Assessoria Orçamentária & Técnica)");
  addParagraph("Especialista em orçamento público, emendas parlamentares, SIAFI, SIOP e FNS.");

  addSubheading("4. Roberto Alves (Assessor Legislativo)");
  addParagraph("Focado em tramitação de projetos de lei, relatorias, comissões e propostas normativas.");

  addSubheading("5. Juliana Mendes (Assessoria de Comunicação & Articulação Política)");
  addParagraph("Focada em relacionamento com lideranças, agendas, eventos, redes sociais e atendimento presencial.");

  addSubheading("6. Mário (Superadmin / Gestor de Infraestrutura Multi-Tenant)");
  addParagraph("Administrador técnico responsável pela governança global, planos de assinatura SaaS e conectividade com APIs federais.");

  // 4. Jornadas por Persona
  addSectionTitle("3", "Mapeamento Detalhado das Jornadas de Usuário");

  addSubheading("Jornada da Deputada Elena Vance");
  addParagraph("Inicia o dia no Dashboard Executivo (/dashboard) para conferir a posição na Câmara e cenário simulado. Revisa volumes financeiros, emite relatórios em PDF ABNT para bancada e prepara discursos com IA em Discurso Territorial.");

  addSubheading("Jornada de Carlos Eduardo (Chefe de Gabinete)");
  addParagraph("Acessa Gestão de Acessos (/gestao-acessos) para auditoria de papéis RBAC. Monitora Alertas de Execução (/alertas-execucao) para evitar perda de prazos de convênios. Aprova lotes de pagamentos em Pagamentos & Remessas (/pagamentos).");

  addSubheading("Jornada de Mariana Santos (Orçamento)");
  addParagraph("Utiliza Consulta & Filtros de Emendas (/consulta-emendas) para rastrear status de emendas LOA, inspecionando tabelas de 9 colunas. Atualiza quadros no Acompanhamento Kanban (/acompanhamento-kanban) e gera relatórios ABNT.");

  addSubheading("Jornada de Roberto Alves (Legislativo)");
  addParagraph("Acompanha PLs e PECs na Pesquisa Legislativa (/pesquisa-legislativa), cadastra proposições, monitora pautas em comissões no Monitoramento Legislativo e analisa sugestões no Banco de Propostas.");

  addSubheading("Jornada de Juliana Mendes (Articulação Política)");
  addParagraph("Navega pelo Mapa Territorial, cadastra lideranças no Diretório (/diretorio-liderancas), organiza agendas e eventos, e opera a Portaria & Check-in (/portaria-checkin) para visitantes.");

  addSubheading("Jornada de Mário (Superadmin)");
  addParagraph("Monitora a saúde dos tenants e jobs de sincronização com SIOP, Transferegov, FNS e TSE no Console Superadmin (/superadmin-console).");

  // 5. Autenticação e Onboarding
  addSectionTitle("4", "Fluxo de Autenticação e Onboarding");
  addParagraph("O acesso ao sistema inicia-se pelo Portal de Login (/entrar) com credenciais funcionais ou Gov.br. No primeiro acesso, o novo gabinete passa pelo assistente de Ativação do Mandato (/ativar-mandato) para configurar exercício financeiro e sincronização inicial.");

  // Paginação e rodapé em todas as páginas
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont("times", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`Mandato Prime — Relatório de Revisão e Jornadas (Página ${i} de ${pageCount})`, MARGIN_LEFT, PAGE_HEIGHT - 10);
  }

  return new Uint8Array(doc.output("arraybuffer") as ArrayBuffer);
}
