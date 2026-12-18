/** Makes saved source text readable at presentation time. Raw evidence stays auditable. */
export function readableAmendmentText(value: string): string {
  const repaired = value
    .replace(/usu�rios/gi, "usuários")
    .replace(/�lcool/gi, "álcool");
  if (!repaired.includes("�")) return repaired;

  // Historical reports can repeat the same justification in the intact type label.
  const words = [...new Set(repaired.match(/[\p{L}\p{M}�]+/gu) ?? [])];
  const legibleWords = words.filter((word) => !word.includes("�"));
  const restored = repaired.replace(/[\p{L}\p{M}�]+/gu, (word) => {
    if (!word.includes("�")) return word;
    const matches = legibleWords.filter(
      (candidate) =>
        candidate.length === word.length &&
        [...word].every((letter, index) =>
          letter === "�"
            ? candidate.charCodeAt(index) > 127
            : letter === candidate[index],
        ),
    );
    return matches.length === 1 ? matches[0] : word;
  });
  return restored.replace(/\S*�\S*/g, "[trecho ilegível na fonte]");
}
