import { HttpsError } from 'firebase-functions/v2/https';

/** Validation only. This module does not publish a public endpoint or establish consent. */
export type FeedbackInput = {
  name: string;
  email: string;
  phone: string;
  answer: string | null;
  feedback: string;
  consentVersion: 'feedback_v1';
  consent: true;
};

const invalid = (): never => { throw new HttpsError('invalid-argument', 'Formulário inválido.'); };
const requiredText = (value: unknown, max: number): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) return invalid();
  return value.trim();
};

export function validateFeedbackInput(kind: 'survey' | 'feedback', value: unknown): FeedbackInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const row = value as Record<string, unknown>;
  const allowed = ['name', 'email', 'phone', 'answer', 'feedback', 'consentVersion', 'consent'];
  if (Object.keys(row).some(key => !allowed.includes(key)) || row.consentVersion !== 'feedback_v1' || row.consent !== true) return invalid();
  const name = requiredText(row.name, 200);
  const email = requiredText(row.email, 254);
  const phone = requiredText(row.phone, 16);
  const feedback = requiredText(row.feedback, 5000);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?\d{10,15}$/.test(phone)) return invalid();
  let answer: string | null = null;
  if (kind === 'survey') answer = requiredText(row.answer, 5000);
  else if (row.answer !== undefined && row.answer !== null) return invalid();
  return { name, email, phone, answer, feedback, consentVersion: 'feedback_v1', consent: true };
}
