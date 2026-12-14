import {renderAlertEmail} from './alert-email-template';
export function renderInvitationEmail(url: string, email = '', cabinet = '') {
  return renderAlertEmail({account:true,category:'Convite para seu gabinete',title:'Seu acesso ao Mandato Prime está pronto',
    description:'A equipe da plataforma preparou o acesso do seu gabinete. Use o convite abaixo para entrar, conferir os dados e concluir a ativação.',
    badge:'CONVITE DE ACESSO',fields:[{label:'Gabinete',value:cabinet},{label:'E-mail do convite',value:email}],
    link:{label:'Acessar meu convite',url},detail:'Este convite é pessoal e deve ser usado pela pessoa indicada. Ao abrir o link, confira se o e-mail corresponde ao seu antes de continuar.',
    footer:'Se você não esperava este convite, ignore esta mensagem ou fale com a equipe que administra o Mandato Prime. Não encaminhe o link: ele dá acesso ao processo de ativação.'});
}
export function renderAccountConfirmationEmail(url: string, email: string) {
  return renderAlertEmail({account:true,category:'Segurança da conta',title:'Confirme seu endereço de e-mail',
    description:'Para confirmar que este endereço pertence a você e continuar a ativação do seu acesso, confirme seu e-mail.',
    badge:'CONFIRMAÇÃO DE CONTA',fields:[{label:'Conta',value:email}],link:{label:'Confirmar meu e-mail',url},
    detail:'Este link de confirmação é individual e temporário. Se você não criou uma conta no Mandato Prime, pode ignorar esta mensagem.',
    footer:'Por segurança, não compartilhe o link de confirmação. Depois de confirmar, volte à página de ativação para concluir o aceite do convite.'});
}

export function renderDeliveryTestEmail() {
  return renderAlertEmail({category:'Comunicação oficial',title:'Alerta de teste · comunicação oficial',
    description:'Este é um exemplo de teste de entrega.',badge:'TESTE DE ENTREGA',
    detail:'Mensagem simulada para conferir aparência e recebimento. Nenhuma alteração real foi detectada.',test:true});
}
