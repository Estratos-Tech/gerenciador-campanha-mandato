export function requiredAccountName(firstName: string, lastName: string): string | null {
  const first = firstName.trim().replace(/\s+/g, " ");
  const last = lastName.trim().replace(/\s+/g, " ");
  if (!first || !last) return null;
  const fullName = `${first} ${last}`;
  return fullName.length <= 160 ? fullName : null;
}
