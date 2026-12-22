import { callCallable } from "./callables";
export type AttendanceState = "waiting" | "called" | "completed" | "withdrawn";
export const attendanceLabels: Record<AttendanceState, string> = {
  waiting: "Aguardando",
  called: "Chamado",
  completed: "Concluído",
  withdrawn: "Retirado",
};
export type Attendance = {
  id: string;
  leaderId: string;
  name: string;
  kind: "meeting" | "visit" | "delivery";
  state: AttendanceState;
  revision: number;
  createdAt: string;
  updatedAt?: string | null;
};
export type AttendanceHistory = {
  id: string;
  attendanceId: string;
  fromState: AttendanceState | null;
  toState: AttendanceState;
  reason: string | null;
  revision: number;
  createdAt: string;
};
type Row = Record<string, unknown>;
const object = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
const id = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const state = (v: unknown): v is AttendanceState =>
  typeof v === "string" && Object.hasOwn(attendanceLabels, v);
const invalid = (): never => {
  throw Error("Resposta de recepção incompatível.");
};
const cursor = (v: unknown, previous: string | null) =>
  v === null || (id(v) && v !== previous);
export async function listAttendance(afterId: string | null) {
  const data = object(
    await callCallable("mandatoPolitical", {
      version: 1,
      action: "listAttendance",
      limit: 20,
      ...(afterId ? { afterId } : {}),
    }),
  );
  if (
    data.version !== 1 ||
    !Array.isArray(data.items) ||
    data.items.length > 20 ||
    !cursor(data.nextAfterId, afterId)
  )
    return invalid();
  return {
    items: data.items.map((v): Attendance => {
      const r = object(v);
      if (
        !id(r.id) ||
        !id(r.leaderId) ||
        typeof r.name !== "string" ||
        !["meeting", "visit", "delivery"].includes(String(r.kind)) ||
        !state(r.state) ||
        !Number.isSafeInteger(r.revision) ||
        Number(r.revision) < 1 ||
        typeof r.createdAt !== "string" ||
        !(r.updatedAt === undefined || r.updatedAt === null || typeof r.updatedAt === "string")
      )
        return invalid();
      return r as Attendance;
    }),
    nextAfterId: data.nextAfterId as string | null,
  };
}
export async function listAttendanceHistory(
  leaderId: string,
  afterId: string | null,
) {
  const data = object(
    await callCallable("mandatoPolitical", {
      version: 1,
      action: "listAttendanceHistory",
      leaderId,
      limit: 20,
      ...(afterId ? { afterId } : {}),
    }),
  );
  if (
    data.version !== 1 ||
    data.leaderId !== leaderId ||
    !Array.isArray(data.items) ||
    data.items.length > 20 ||
    !cursor(data.nextAfterId, afterId)
  )
    return invalid();
  return {
    items: data.items.map((v): AttendanceHistory => {
      const r = object(v);
      if (
        !id(r.id) ||
        !id(r.attendanceId) ||
        !(r.fromState === null || state(r.fromState)) ||
        !state(r.toState) ||
        !(r.reason === null || typeof r.reason === "string") ||
        typeof r.createdAt !== "string" ||
        !Number.isSafeInteger(r.revision) ||
        Number(r.revision) < 1
      )
        return invalid();
      return r as AttendanceHistory;
    }),
    nextAfterId: data.nextAfterId as string | null,
  };
}
export const attendanceHistoryQuery = (
  leaderId: string,
  afterId: string | null,
) => ({
  queryKey: ["reception-history", leaderId, afterId],
  staleTime: 15_000,
  queryFn: () => listAttendanceHistory(leaderId, afterId),
});
export const receptionQueueQuery = (afterId: string | null) => ({
  queryKey: ["reception-queue", afterId],
  staleTime: 5_000,
  queryFn: () => listAttendance(afterId),
});
export async function receptionLeaders(afterId: string | null) {
  const data = object(
    await callCallable("mandatoPolitical", {
      version: 1,
      action: "listReception",
      limit: 20,
      ...(afterId ? { afterId } : {}),
    }),
  );
  if (
    data.version !== 1 ||
    !Array.isArray(data.items) ||
    data.items.length > 20 ||
    !cursor(data.nextAfterId, afterId)
  )
    return invalid();
  return {
    items: data.items.map((v) => {
      const r = object(v);
      if (!id(r.id) || typeof r.name !== "string") return invalid();
      return { id: r.id, name: r.name };
    }),
    nextAfterId: data.nextAfterId as string | null,
  };
}
export type ReceptionOperation =
  | {
      action: "createAttendance";
      operationId: string;
      leaderId: string;
      kind: Attendance["kind"];
    }
  | {
      action: "transitionAttendance";
      operationId: string;
      leaderId: string;
      attendanceId: string;
      expectedRevision: number;
      state: AttendanceState;
      reason?: string;
    };
export async function saveReception(operation: ReceptionOperation) {
  const r = object(
    await callCallable("mandatoPolitical", { version: 1, ...operation }),
  );
  if (
    r.version !== 1 ||
    r.status !== "completed" ||
    r.operationId !== operation.operationId ||
    !id(r.resourceId) ||
    !Number.isSafeInteger(r.revision)
  )
    return invalid();
  return r;
}
