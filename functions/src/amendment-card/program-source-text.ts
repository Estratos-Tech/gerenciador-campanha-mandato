/** Presentation normalization only; original connector payloads remain unchanged. */
const sourceEncodingRepairs: Array<[RegExp, string]> = [
  [/usu[�?]rios/gi, "usuários"],
  [/[�?]lcool/gi, "álcool"],
  [/A[�?][�?]es/g, "Ações"],
  [/a[�?][�?]es/g, "ações"],
  [/A[�?][�?]o/g, "Ação"],
  [/a[�?][�?]o/g, "ação"],
  [/Sustent[�?]vel/g, "Sustentável"],
  [/sustent[�?]vel/g, "sustentável"],
  [/sustent[�?]veis/g, "sustentáveis"],
  [/aquisi[�?][�?]o/g, "aquisição"],
  [/m[�?]quinas/g, "máquinas"],
  [/produ[�?][�?]o/g, "produção"],
  [/implanta[�?][�?]o/g, "implantação"],
  [/pavimenta[�?][�?]o/g, "pavimentação"],
  [/integra[�?][�?]o/g, "integração"],
  [/Exist[�?]ncia/g, "Existência"],
  [/exist[�?]ncia/g, "existência"],
  [/dota[�?][�?]o/g, "dotação"],
  [/or[�?]ament[�?]ria/g, "orçamentária"],
  [/or[�?]ament[�?]rio/g, "orçamentário"],
  [/disponibiliza[�?][�?]o/g, "disponibilização"],
  [/[�?]rg[�?]os/g, "órgãos"],
  [/princ[�?]pios/g, "princípios"],
  [/efici[�?]ncia/g, "eficiência"],
  [/efic[�?]cia/g, "eficácia"],
  [/respons[�?]veis/g, "responsáveis"],
  [/apoio [�?] produ/g, "apoio à produ"],
  [/destinadas [�?] integra/g, "destinadas à integra"],
  [/atendimento [�?]s/g, "atendimento às"],
];

const windows1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const windowsBytes = [
  128, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 142, 145, 146,
  147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 158, 159,
];
const byte = (char: string) => {
  const i = windows1252.indexOf(char);
  return i >= 0 ? windowsBytes[i] : char.charCodeAt(0);
};
export function repairProgramText(
  value: unknown,
  max = Number.MAX_SAFE_INTEGER,
): string {
  let result = String(value ?? "")
    .trim()
    .slice(0, max);
  for (let pass = 0; pass < 3; pass++) {
    const next = result.replace(
      /(?:[ÃÂ][\u0080-\u00bf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]|â[\u0080-\u00bf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]{2})+/g,
      (chunk) => {
        try {
          return new TextDecoder("utf-8", { fatal: true }).decode(
            Uint8Array.from([...chunk].map(byte)),
          );
        } catch {
          return chunk;
        }
      },
    );
    if (next === result) break;
    result = next;
  }
  for (const [pattern, replacement] of sourceEncodingRepairs)
    result = result.replace(pattern, replacement);
  const words: Record<string, string> = {
    estrutura: "estruturação",
    promo: "promoção",
    produ: "produção",
    organiza: "organização",
    aquisi: "aquisição",
    implanta: "implantação",
    pavimenta: "pavimentação",
    integra: "integração",
  };
  result = result.replace(
    /\b(estrutura|promo|produ|organiza|aquisi|implanta|pavimenta|integra)[�?]{2}o\b/gi,
    (word, stem: string) => {
      const restored = words[stem.toLowerCase()];
      if (word === word.toUpperCase()) return restored.toUpperCase();
      return word[0] === word[0].toUpperCase()
        ? restored[0].toUpperCase() + restored.slice(1)
        : restored;
    },
  );
  // Only separators between recognized components of a parliamentary-program title.
  if (/^Emendas Parlamentares\b/i.test(result))
    result = result
      .replace(
        /(Emendas Parlamentares)\s+[� ?]+\s+(?=[A-Z0-9]{4}\b)/gi,
        "$1 · ",
      )
      .replace(/(\b[A-Z0-9]{4})\s+[� ?]+\s+(?=(?:CV|CR|TED)\b)/g, "$1 · ")
      .replace(/(\b(?:CV|CR|TED))\s+[� ?]+\s+(?=\p{L})/gu, "$1 · ");
  return result;
}
