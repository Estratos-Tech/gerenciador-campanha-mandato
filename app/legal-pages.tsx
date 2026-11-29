'use client';

import { PresentationScope } from '@/components/ui/presentation-scope';
import './biblioteca-2.css';
import { ShieldCheck, Trash2 } from 'lucide-react';

const supportEmail = 'gabriel@estratostech.com';

function LegalShell({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <PresentationScope><main className="b2-legal min-h-screen bg-slate-950 px-5 py-12 text-slate-900">
      <article className="mx-auto max-w-3xl rounded-3xl bg-white p-7 shadow-2xl sm:p-12">
        <header className="border-b border-slate-200 pb-8">
          <div className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-blue-900 text-white">
            {icon}
          </div>
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-800">Mandato Prime</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-3 text-base leading-7 text-slate-600">{subtitle}</p>
          <p className="mt-3 text-sm text-slate-500">Última atualização: 5 de outubro de 2026</p>
        </header>
        <div className="legal-content mt-8 space-y-8 text-[15px] leading-7 text-slate-700">{children}</div>
        <footer className="mt-10 border-t border-slate-200 pt-6 text-sm text-slate-500">
          Tech To You LTDA — CNPJ 57.387.028/0001-40. Contato de privacidade e suporte: <a className="font-semibold text-blue-800 underline" href={`mailto:${supportEmail}`}>{supportEmail}</a>
        </footer>
      </article>
    </main></PresentationScope>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h2 className="mb-2 text-xl font-extrabold text-slate-950">{title}</h2>{children}</section>;
}

export function PrivacyPolicyPage() {
  return (
    <LegalShell
      title="Política de Privacidade"
      subtitle="Esta política explica como o Mandato Prime trata os dados usados na gestão eleitoral e na integração opcional com o Instagram."
      icon={<ShieldCheck className="size-6" />}
    >
      <Section title="1. Dados tratados">
        <p>Quando uma campanha conecta uma conta profissional do Instagram, tratamos o identificador e o nome do perfil, quantidade de seguidores, publicações, reels e stories, além de métricas de alcance, curtidas, comentários e evolução no período selecionado. Também tratamos os dados operacionais que o usuário cadastra no sistema, conforme as funcionalidades contratadas.</p>
      </Section>
      <Section title="2. Finalidades">
        <p>Os dados do Instagram são usados exclusivamente para exibir indicadores ao próprio usuário da campanha, acompanhar a evolução do perfil e produzir análises estratégicas solicitadas dentro do sistema. Essa integração não publica conteúdo, não envia mensagens e não altera nem exclui dados do Instagram.</p>
      </Section>
      <Section title="3. Base legal e controle do usuário">
        <p>O tratamento decorrente da integração acontece mediante autorização expressa do administrador da conta profissional. A conexão é opcional e pode ser revogada a qualquer momento nas Configurações do Mandato Prime.</p>
      </Section>
      <Section title="4. Compartilhamento e operadores">
        <p>Usamos serviços de infraestrutura e processamento necessários ao funcionamento da plataforma, incluindo Firebase/Google Cloud para autenticação e armazenamento e OpenAI para gerar análises estratégicas quando o usuário solicitar. Cada campanha permanece isolada por identificador próprio. Não vendemos dados pessoais.</p>
      </Section>
      <Section title="5. Segurança e retenção">
        <p>Credenciais de integração são armazenadas em ambiente protegido e não são exibidas aos usuários. Mantemos os dados enquanto a conta estiver ativa ou pelo prazo necessário às finalidades informadas, obrigações legais e defesa de direitos. Após a desconexão, o usuário pode solicitar a exclusão definitiva.</p>
      </Section>
      <Section title="6. Direitos do titular">
        <p>O titular pode solicitar confirmação, acesso, correção, portabilidade, revogação do consentimento e exclusão, observadas as hipóteses legais de conservação. As solicitações podem ser feitas pelo e-mail informado abaixo.</p>
      </Section>
    </LegalShell>
  );
}

export function DataDeletionPage() {
  return (
    <LegalShell
      title="Exclusão de dados"
      subtitle="Você controla a conexão com o Instagram e pode solicitar a remoção dos dados associados à sua campanha."
      icon={<Trash2 className="size-6" />}
    >
      <Section title="Desconectar o Instagram">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Entre no Mandato Prime com a conta administradora da campanha.</li>
          <li>Abra <strong>Configurações</strong> e localize <strong>Conexão com o Instagram</strong>.</li>
          <li>Clique em <strong>Desconectar</strong>. A plataforma deixará de consultar novos dados imediatamente.</li>
        </ol>
      </Section>
      <Section title="Solicitar exclusão definitiva">
        <p>Envie um pedido para <a className="font-semibold text-blue-800 underline" href={`mailto:${supportEmail}?subject=Exclusão de dados do Mandato Prime`}>{supportEmail}</a>, usando o e-mail cadastrado na campanha e informando o nome da conta do Instagram conectada. Confirmaremos a identidade do solicitante antes de excluir os dados.</p>
      </Section>
      <Section title="Prazo e alcance">
        <p>Após a validação, os dados da integração — conexão, tokens, métricas e históricos vinculados — serão excluídos dos sistemas ativos em até 15 dias. Registros que precisem ser preservados por obrigação legal ou segurança serão mantidos somente pelo período exigido e com acesso restrito.</p>
      </Section>
    </LegalShell>
  );
}
