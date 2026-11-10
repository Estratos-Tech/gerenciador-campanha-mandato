export function smallTalkReply(message: string): string | undefined {
  const text = message.normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

  if (/^(oi+|ola+|opa|e ai|bom dia|boa tarde|boa noite)( (tudo bem|tudo bom|como vai|beleza))?$/.test(text)) {
    return 'Oi! Como posso te ajudar hoje?';
  }
  if (/^(tudo bem|tudo bom|como vai|como voce esta)$/.test(text)) {
    return 'Tudo bem por aqui! Como posso te ajudar?';
  }
  if (/^(obrigad[oa]|muito obrigad[oa]|valeu|agradeco)( pela ajuda)?$/.test(text)) {
    return 'Por nada! Se precisar de mais alguma coisa, é só me chamar.';
  }
}
