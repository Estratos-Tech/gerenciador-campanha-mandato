/** Repairs confirmed source encoding defects before rendering archived program text. */
export function readableAmendmentText(value: string): string {
  const repaired = value
    .replace(/usu�rios/gi, "usuários")
    .replace(/�lcool/gi, "álcool");
  return repaired.replace(/\S*�\S*/g, "[trecho ilegível na fonte]");
}
