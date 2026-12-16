export const BLUEPRINT_CONSTRAINTS = {
  id: {
    minLength: 1,
    maxLength: 128,
    pattern: /^[a-zA-Z0-9_\-]+$/,
  },
  userProfile: {
    displayName: { minLength: 1, maxLength: 120 },
    roles: ["admin", "assessor", "leitura"] as const,
  },
  userPrivateInfo: {
    email: { minLength: 3, maxLength: 160 },
    cpf: {
      minLength: 11,
      maxLength: 14,
      pattern: /^(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})$/,
    },
  },
  tenantMandato: {
    parlamentarNome: { minLength: 2, maxLength: 120 },
    cargo: { minLength: 2, maxLength: 60 },
    gabineteNumero: {
      minLength: 1,
      maxLength: 20,
      pattern: /^[a-zA-Z0-9\-]+$/,
    },
    partido: { minLength: 2, maxLength: 20 },
    uf: {
      minLength: 2,
      maxLength: 2,
      pattern: /^[A-Z]{2}$/,
    },
    anoBase: ["2024", "2025", "2026"] as const,
    status: ["ativo", "pendente", "suspenso"] as const,
  },
  tenantPrivateFiscal: {
    parlamentarCpf: {
      minLength: 11,
      maxLength: 14,
      pattern: /^(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})$/,
    },
  },
  tenantMember: {
    nome: { minLength: 2, maxLength: 120 },
    perfil: { minLength: 2, maxLength: 60 },
    areas: { minLength: 2, maxLength: 120 },
    status: ["Ativo", "Pausado", "Convite Enviado"] as const,
  },
} as const;

export function formatCpfInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function isValidCpf(value: string): boolean {
  if (!/^[0-9.\-\s]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const check = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) {
      sum += Number(digits[i]) * (length + 1 - i);
    }
    const rest = (sum * 10) % 11;
    return (rest === 10 ? 0 : rest) === Number(digits[length]);
  };
  return check(9) && check(10);
}

export function sanitizeId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "-")
    .slice(0, BLUEPRINT_CONSTRAINTS.id.maxLength);
}
