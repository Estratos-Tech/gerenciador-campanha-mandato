import type { ReactNode } from "react";
import { LockKeyhole } from "lucide-react";
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((v) => v[0])
    .join("")
    .toUpperCase();
export function Portrait({ name }: { name: string }) {
  return (
    <span className="sp-portrait" aria-hidden="true">
      {initials(name)}
    </span>
  );
}
export function Tag({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <span className={`sp-tag ${tone}`}>{children}</span>;
}
export function Unavailable({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sp-unavailable">
      <LockKeyhole aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </div>
  );
}
export function Metric({
  label,
  value,
  children,
}: {
  label: string;
  value: ReactNode;
  children: ReactNode;
}) {
  return (
    <dl className="sp-console-panel sp-kpi">
      <dt>{label}</dt>
      <dd>{value}</dd>
      <small>{children}</small>
    </dl>
  );
}
