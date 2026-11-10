const campaignFeatures = [
  {
    title: 'Apoiadores e cadastros',
    pain: 'Contatos ficam espalhados em celulares, planilhas e conversas.',
    wound: 'A equipe não sabe quem já recebeu retorno, quem trouxe cada pessoa ou se o mesmo apoiador foi cadastrado mais de uma vez.',
    cure: 'Centralizar apoiadores, informações, origens e histórico de relacionamento.',
    result: 'Cada contato deixa de ser apenas um nome e passa a ter contexto.',
    media: 'Cadastro e histórico de um apoiador'
  },
  {
    title: 'Lideranças e rede',
    pain: 'A equipe conhece as lideranças, mas não visualiza a rede construída por cada uma.',
    wound: 'Contatos são disputados, o trabalho de mobilização fica invisível e ninguém sabe claramente quem acompanha cada grupo.',
    cure: 'Uma árvore organiza lideranças, origens, indicações e pessoas vinculadas.',
    result: 'A rede deixa de depender da memória e passa a ser visualizada.',
    media: 'Árvore de lideranças e indicações'
  },
  {
    title: 'Grupos e engajamentos',
    pain: 'Pessoas com interesses diferentes acabam tratadas como um único público.',
    wound: 'Mensagens perdem relevância e interações importantes ficam enterradas em conversas antigas.',
    cure: 'Organizar pessoas em grupos e registrar mensagens, enquetes, notas e interações.',
    result: 'A equipe entende com quem está falando e o que já aconteceu.',
    media: 'Organização de grupos e interações'
  },
  {
    title: 'Território',
    pain: 'A equipe possui mapas e números, mas não consegue transformá-los em presença.',
    wound: 'Regiões importantes ficam sem cobertura e recursos são direcionados sem uma visão territorial compartilhada.',
    cure: 'Relacionar resultados eleitorais, apoiadores, lideranças, comunidades e ações em um mapa navegável.',
    result: 'O mapa deixa de mostrar apenas lugares e passa a orientar decisões.',
    media: 'Navegação e seleção de uma região'
  },
  {
    title: 'Resultados eleitorais',
    pain: 'Os resultados oficiais existem, mas são difíceis de relacionar com a operação.',
    wound: 'A equipe conhece o total de votos, mas não entende onde ganhou força ou perdeu presença.',
    cure: 'Organizar o resultado por território, candidato e eleição, preservando a origem oficial.',
    result: 'Os números da eleição passam a explicar o território.',
    media: 'Resultado por estado, município ou região'
  },
  {
    title: 'Agenda da campanha',
    pain: 'Compromissos circulam em mensagens e calendários diferentes.',
    wound: 'Ocorrem conflitos de horário, falhas de cobertura e mobilizações preparadas tarde demais.',
    cure: 'Centralizar compromissos do candidato e da equipe, relacionando agenda e território.',
    result: 'A agenda deixa de ser apenas um horário e passa a orientar a mobilização.',
    media: 'Criação e organização de compromisso'
  },
  {
    title: 'Mobilização',
    pain: 'A equipe sabe que haverá um evento, mas não sabe quem pode ajudar.',
    wound: 'Responsabilidades ficam indefinidas e pessoas disponíveis deixam de ser acionadas.',
    cure: 'Relacionar eventos, lideranças, apoiadores, território e funções de mobilização.',
    result: 'Cada compromisso chega às pessoas certas com responsabilidades claras.',
    media: 'Seleção de equipe para um evento'
  },
  {
    title: 'Estratégias e roteiros',
    pain: 'Objetivos, ideias e decisões ficam em documentos e conversas diferentes.',
    wound: 'A equipe repete discussões e perde o contexto que levou a cada decisão.',
    cure: 'Centralizar objetivos, estratégias, roteiros e publicações relacionadas.',
    result: 'A estratégia deixa de ser uma conversa passageira e passa a ter memória.',
    media: 'Criação de uma estratégia'
  },
  {
    title: 'Instagram e indicadores',
    pain: 'Curtidas e seguidores são observados isoladamente.',
    wound: 'A equipe vê números, mas não entende evolução, período ou relação com a estratégia.',
    cure: 'Organizar métricas, publicações, stories, reels e evolução de seguidores.',
    result: 'Os indicadores sociais ganham contexto e período.',
    media: 'Indicadores e evolução do Instagram'
  },
  {
    title: 'Financeiro da campanha',
    pain: 'Despesas e previsões são controladas em planilhas separadas.',
    wound: 'A equipe perde a visão do orçamento, enfrenta duplicidades e demora para entender o saldo.',
    cure: 'Centralizar despesas, categorias, previsões, revisões e documentos.',
    result: 'O financeiro passa a mostrar o caminho completo de cada recurso.',
    media: 'Painel financeiro e filtros'
  },
  {
    title: 'Prestadores e operação',
    pain: 'Custos de prestadores, veículos e combustível aparecem em controles diferentes.',
    wound: 'Fica difícil saber quem prestou o serviço, qual veículo foi usado e se o lançamento já existe.',
    cure: 'Relacionar despesas a prestadores, veículos, combustível, documentos e categorias.',
    result: 'Os custos deixam de ser números isolados e passam a ter origem.',
    media: 'Prestadores, veículos e combustível'
  },
  {
    title: 'Pagamentos',
    pain: 'Uma remessa enviada ao banco pode ser confundida com pagamento concluído.',
    wound: 'A equipe assume uma quitação ainda não comprovada e perde segurança na conciliação.',
    cure: 'Separar preparado, enviado, aceito, processado e confirmado.',
    result: 'Cada pagamento permanece no estado que as evidências realmente comprovam.',
    media: 'Trilha de estados do pagamento'
  },
  {
    title: 'Mobilização comunitária',
    pain: 'Eventos, locais e oportunidades comunitárias são acompanhados manualmente.',
    wound: 'Informações se repetem e mobilizações são preparadas tarde.',
    cure: 'Organizar fontes, eventos, locais, agendas e mobilizações com revisão da equipe.',
    result: 'Oportunidades comunitárias passam a fazer parte do planejamento territorial.',
    media: 'Eventos e mobilizações comunitárias'
  }
];

const mandateFeatures = [
  {
    title: 'Meu Resultado',
    pain: 'O resultado eleitoral está publicado, mas não conta sozinho a história do território.',
    wound: 'A equipe vê o total, mas não identifica rapidamente onde o voto tem mais força.',
    cure: 'Apresentar desempenho, votos válidos e distribuição por região ou município.',
    result: 'O resultado eleitoral se torna um ponto de partida para o mandato.',
    media: 'Meu Resultado e força territorial'
  },
  {
    title: 'Território do mandato',
    pain: 'O gabinete atende muitas regiões sem uma leitura territorial comum.',
    wound: 'Demandas, presença e histórico eleitoral ficam desconectados.',
    cure: 'Navegar entre Brasil, estado, município ou região e relacionar dados do mandato.',
    result: 'O território passa a organizar prioridades e presença.',
    media: 'Navegação pelo mapa do mandato'
  },
  {
    title: 'Agenda pública e privada',
    pain: 'Compromissos internos e agendas públicas ficam separados.',
    wound: 'A equipe perde a visão da rotina e pode confundir publicação com presença confirmada.',
    cure: 'Organizar agenda privada e consultar agendas públicas mantendo a origem de cada compromisso.',
    result: 'O gabinete acompanha a agenda sem apagar a diferença entre informação interna e pública.',
    media: 'Agendas do parlamentar e da equipe'
  },
  {
    title: 'Propostas',
    pain: 'Propostas ficam distribuídas entre arquivos e fontes eleitorais.',
    wound: 'A assessoria demora para localizar o compromisso original e seu contexto.',
    cure: 'Organizar propostas e documentos oficiais por identidade, eleição e território.',
    result: 'O compromisso público fica mais fácil de consultar e acompanhar.',
    media: 'Consulta de propostas oficiais'
  },
  {
    title: 'Atividade parlamentar',
    pain: 'Discursos e atividades estão distribuídos em diferentes portais.',
    wound: 'O histórico fica fragmentado e a comunicação demora para localizar evidências.',
    cure: 'Reunir referências da Câmara e do Senado, indicando fonte e período.',
    result: 'A atuação pública fica mais fácil de pesquisar e explicar.',
    media: 'Atividade e referências parlamentares'
  },
  {
    title: 'Comunicação pública',
    pain: 'A produção de conteúdo começa sem uma visão organizada da atuação.',
    wound: 'A equipe repete pesquisas e corre o risco de comunicar sem a evidência correta.',
    cure: 'Conectar atividade, discursos, propostas e contexto do mandato.',
    result: 'A comunicação parte de referências organizadas.',
    media: 'Pesquisa para comunicação do mandato'
  },
  {
    title: 'Emendas parlamentares',
    pain: 'As informações estão distribuídas entre diferentes portais públicos.',
    wound: 'A equipe perde horas cruzando documentos e pode confundir valores de etapas diferentes.',
    cure: 'Reunir evidências do Portal da Transparência, SIOP e Transferegov mantendo cada fonte identificada.',
    result: 'Uma visão organizada sem apagar a origem da informação.',
    media: 'Detalhe de emenda e fontes oficiais'
  },
  {
    title: 'Monitoramento e alertas',
    pain: 'Mudanças só são percebidas quando alguém consulta novamente os portais.',
    wound: 'A equipe trabalha de maneira reativa e repete verificações manuais.',
    cure: 'Monitorar escopos configurados e alertar mudanças relevantes sem repetir notificações.',
    result: 'A equipe deixa de depender apenas da consulta manual.',
    media: 'Histórico e alerta de atualização'
  },
  {
    title: 'Pesquisa legislativa',
    pain: 'Pesquisar referências legislativas consome tempo e exige várias fontes.',
    wound: 'O conhecimento fica concentrado e resultados parciais podem ser tratados como conclusivos.',
    cure: 'Organizar consultas, resultados salvos, fontes e limites de cobertura.',
    result: 'A pesquisa fica reutilizável sem perder suas ressalvas.',
    media: 'Pesquisa legislativa salva'
  },
  {
    title: 'Inteligência artificial',
    pain: 'Transformar informação em resumo, análise e roteiro exige tempo.',
    wound: 'Automação sem limites pode produzir certezas que as fontes não comprovam.',
    cure: 'Usar IA para apoiar pesquisa e organização, mantendo fontes, permissões e revisão humana.',
    result: 'A IA acelera o trabalho, mas a decisão continua com a equipe.',
    media: 'Assistente apoiando uma análise'
  },
  {
    title: 'Notas e reembolsos',
    pain: 'Documentos, comprovantes e estados de revisão ficam espalhados.',
    wound: 'A equipe confunde documento anexado, aprovação e pagamento realizado.',
    cure: 'Organizar notas, anexos, revisões e estados de reembolso.',
    result: 'Cada documento ocupa uma etapa clara do processo.',
    media: 'Revisão de nota e reembolso'
  },
  {
    title: 'Financeiro do mandato',
    pain: 'Despesas administrativas precisam de contexto e responsabilidade.',
    wound: 'Sem estados claros, documentos e pagamentos podem ser interpretados de forma incorreta.',
    cure: 'Organizar despesas, comprovações e acompanhamento financeiro com acesso restrito.',
    result: 'O gabinete acompanha recursos com clareza e rastreabilidade.',
    media: 'Painel financeiro do mandato'
  },
  {
    title: 'Assistente no WhatsApp',
    pain: 'A informação está no sistema, mas nem sempre a equipe está diante do computador.',
    wound: 'Perguntas simples dependem de terceiros e dados circulam sem controle em conversas informais.',
    cure: 'Permitir consultas por contatos autorizados, texto ou áudio, sem alterações ou pagamentos.',
    result: 'A informação chega ao assessor sem ultrapassar suas permissões.',
    media: 'Consulta autorizada pelo WhatsApp'
  }
];

function escapeHtml(value) {
  return value.replace(/[&<>'"]/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  })[character]);
}

function featureTemplate(feature, index, type) {
  const prefix = type === 'campaign' ? 'C' : 'M';
  const id = `${type}-${index + 1}`;
  const label = type === 'campaign' ? 'Gestão de Campanhas' : 'Gestão de Mandatos';
  const number = String(index + 1).padStart(2, '0');
  const variant = index % 2;
  return `
    <section class="story feature-story feature-variant-${variant}" id="${id}" data-title="${escapeHtml(feature.title)}" data-section="${type}">
      <div class="story-inner feature-grid">
        <div class="feature-heading reveal">
          <span class="feature-number">${prefix}${number}</span>
          <div><small>${label}</small><h2>${escapeHtml(feature.title)}</h2></div>
        </div>
        <div class="feature-narrative reveal">
          <article class="pain"><small>Dor</small><p>${escapeHtml(feature.pain)}</p></article>
          <article class="wound"><small>A ferida</small><p>${escapeHtml(feature.wound)}</p></article>
          <article class="cure"><small>A cura</small><p>${escapeHtml(feature.cure)}</p></article>
        </div>
        <div class="feature-result reveal"><small>Resultado</small><p>${escapeHtml(feature.result)}</p></div>
        <div class="media-reserved reveal" data-video-slot="${id}" data-future-video="./assets/videos/${id}.webm" aria-label="Espaço reservado para microvídeo: ${escapeHtml(feature.media)}">
          <div class="media-browser">
            <div class="browser-head" aria-hidden="true"><i></i><i></i><i></i></div>
            <div class="media-stage">
              <div class="media-placeholder">
                <span class="play-mark" aria-hidden="true">▶</span>
                <strong>${escapeHtml(feature.media)}</strong>
                <small>Espaço reservado para microvídeo de 5–12 segundos</small>
              </div>
            </div>
          </div>
          <span class="media-tag">Microvídeo reservado</span>
        </div>
      </div>
    </section>`;
}

document.querySelector('#campaign-features').innerHTML = campaignFeatures.map((feature,index) => featureTemplate(feature,index,'campaign')).join('');
document.querySelector('#mandate-features').innerHTML = mandateFeatures.map((feature,index) => featureTemplate(feature,index,'mandate')).join('');

const sections = [...document.querySelectorAll('.story')];
const dialog = document.querySelector('#summary-dialog');
const summaryNav = document.querySelector('#summary-nav');
const chapterLabel = document.querySelector('#chapter-label');
const progressBar = document.querySelector('#story-progress-bar');
const summaryCount = document.querySelector('#summary-count');
const mobileSegments = document.querySelector('#mobile-story-segments');
const storyCounter = document.querySelector('#story-counter');
const previousButton = document.querySelector('#story-previous');
const nextButton = document.querySelector('#story-next');
const storyHint = document.querySelector('#mobile-story-hint');
const storyMedia = window.matchMedia('(max-width: 759px)');

mobileSegments.innerHTML = sections.map(() => '<i></i>').join('');

summaryNav.innerHTML = sections.map((section,index) => `
  <a href="#${section.id}" data-target="${section.id}">
    <span>${String(index + 1).padStart(2,'0')}</span>
    <span><strong>${escapeHtml(section.dataset.title)}</strong><small>${escapeHtml(section.dataset.section)}</small></span>
    <i></i>
  </a>`).join('');

function openSummary() {
  if (typeof dialog.showModal === 'function') dialog.showModal();
}

function closeSummary() {
  if (dialog.open) dialog.close();
}

function isDarkStory(section) {
  return ['problem-story','chapter','bridge','transparency','final-cta'].some(className => section.classList.contains(className));
}

function updateStoryChrome() {
  const current = sections[activeIndex];
  chapterLabel.textContent = current.dataset.title;
  storyCounter.textContent = `${activeIndex + 1} / ${sections.length}`;
  summaryCount.textContent = `Seção ${activeIndex + 1} de ${sections.length}`;
  progressBar.style.width = `${((activeIndex + 1) / sections.length) * 100}%`;
  previousButton.disabled = activeIndex === 0;
  nextButton.disabled = activeIndex === sections.length - 1;
  document.body.classList.toggle('story-dark',isDarkStory(current));
  mobileSegments.classList.toggle('on-dark',isDarkStory(current));
  mobileSegments.querySelectorAll('i').forEach((segment,index) => {
    segment.classList.toggle('complete',index < activeIndex);
    segment.classList.toggle('active',index === activeIndex);
  });
  summaryNav.querySelectorAll('a').forEach(link => link.classList.toggle('active',link.dataset.target === current.id));
}

function setActiveStory(index,{updateHash = true} = {}) {
  const nextIndex = Math.max(0,Math.min(index,sections.length - 1));
  activeIndex = nextIndex;
  sections.forEach((section,sectionIndex) => {
    section.classList.toggle('story-active',sectionIndex === activeIndex);
    section.classList.toggle('story-before',sectionIndex < activeIndex);
    section.classList.toggle('story-after',sectionIndex > activeIndex);
  });
  updateStoryChrome();
  if (updateHash) history.replaceState(null,'',`#${sections[activeIndex].id}`);
}

function applyStoryMode() {
  if (storyMedia.matches) {
    document.body.classList.add('story-mode');
    const hashIndex = sections.findIndex(section => `#${section.id}` === location.hash);
    setActiveStory(hashIndex >= 0 ? hashIndex : activeIndex,{updateHash:false});
    if (!sessionStorage.getItem('gc-story-hint-seen')) {
      storyHint.classList.add('show');
      window.setTimeout(() => storyHint.classList.remove('show'),1700);
      sessionStorage.setItem('gc-story-hint-seen','1');
    }
  } else {
    document.body.classList.remove('story-mode','story-dark');
    sections.forEach(section => section.classList.remove('story-active','story-before','story-after'));
  }
}

document.querySelector('#summary-open').addEventListener('click',openSummary);
document.querySelectorAll('[data-open-summary]').forEach(button => button.addEventListener('click',openSummary));
document.querySelector('#summary-close').addEventListener('click',closeSummary);
dialog.addEventListener('click',event => { if (event.target === dialog) closeSummary(); });
summaryNav.addEventListener('click',event => {
  const link = event.target.closest('a');
  if (!link) return;
  if (storyMedia.matches) {
    event.preventDefault();
    const targetIndex = sections.findIndex(section => section.id === link.dataset.target);
    if (targetIndex >= 0) setActiveStory(targetIndex);
  }
  closeSummary();
});

previousButton.addEventListener('click',event => {
  event.stopPropagation();
  setActiveStory(activeIndex - 1);
});
nextButton.addEventListener('click',event => {
  event.stopPropagation();
  setActiveStory(activeIndex + 1);
});

let suppressTapUntil = 0;
document.addEventListener('click',event => {
  if (!storyMedia.matches || dialog.open) return;
  if (Date.now() < suppressTapUntil) return;
  if (event.target.closest('a,button,dialog')) return;
  if (event.clientX < window.innerWidth * .42) setActiveStory(activeIndex - 1);
  else setActiveStory(activeIndex + 1);
});

let swipeStart = null;
document.addEventListener('touchstart',event => {
  if (!storyMedia.matches || dialog.open || event.touches.length !== 1) return;
  const touch = event.touches[0];
  swipeStart = {x:touch.clientX,y:touch.clientY};
},{passive:true});
document.addEventListener('touchend',event => {
  if (!swipeStart || !storyMedia.matches || dialog.open || !event.changedTouches.length) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - swipeStart.x;
  const dy = touch.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
  suppressTapUntil = Date.now() + 450;
  setActiveStory(dx < 0 ? activeIndex + 1 : activeIndex - 1);
},{passive:true});

document.querySelectorAll('a[href^="#"]').forEach(link => link.addEventListener('click',event => {
  if (!storyMedia.matches || link.closest('#summary-nav')) return;
  const id = link.getAttribute('href').slice(1);
  const targetIndex = sections.findIndex(section => section.id === id);
  if (targetIndex < 0) return;
  event.preventDefault();
  setActiveStory(targetIndex);
}));

const visibleObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) entry.target.classList.add('visible');
  });
},{threshold:.16});
sections.forEach(section => visibleObserver.observe(section));

let activeIndex = 0;
const activeObserver = new IntersectionObserver(entries => {
  if (storyMedia.matches) return;
  const visible = entries.filter(entry => entry.isIntersecting).sort((a,b) => b.intersectionRatio - a.intersectionRatio)[0];
  if (!visible) return;
  activeIndex = sections.indexOf(visible.target);
  const title = visible.target.dataset.title;
  chapterLabel.textContent = title;
  summaryCount.textContent = `Seção ${activeIndex + 1} de ${sections.length}`;
  progressBar.style.width = `${((activeIndex + 1) / sections.length) * 100}%`;
  summaryNav.querySelectorAll('a').forEach(link => link.classList.toggle('active',link.dataset.target === visible.target.id));
},{threshold:[.35,.55,.75]});
sections.forEach(section => activeObserver.observe(section));

document.addEventListener('keydown',event => {
  if (dialog.open) return;
  if (storyMedia.matches && (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'PageDown')) {
    event.preventDefault();
    setActiveStory(activeIndex + 1);
    return;
  }
  if (storyMedia.matches && (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp')) {
    event.preventDefault();
    setActiveStory(activeIndex - 1);
    return;
  }
  if (event.key === 'ArrowDown' || event.key === 'PageDown') {
    event.preventDefault();
    sections[Math.min(activeIndex + 1,sections.length - 1)].scrollIntoView({behavior:'smooth'});
  }
  if (event.key === 'ArrowUp' || event.key === 'PageUp') {
    event.preventDefault();
    sections[Math.max(activeIndex - 1,0)].scrollIntoView({behavior:'smooth'});
  }
});

const whatsappMessage = 'Olá! Quero conhecer o Gerenciador de Campanha e Mandato e agendar uma demonstração. Minha principal necessidade é: campanha, mandato ou ambos.';
document.querySelector('#whatsapp-cta').href = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;

storyMedia.addEventListener('change',applyStoryMode);
applyStoryMode();

// Quando os microvídeos estiverem prontos, coloque-os em dist/assets/videos/
// usando os nomes registrados em data-future-video. O carregador abaixo só
// substitui o espaço reservado quando o arquivo for explicitamente habilitado.
