import {
  callCallable,
  generateOperationId,
  normalizeCallableError,
} from "./callables";

export type EventSummary = {
  id: string;
  title: string;
  location: string;
  startsAt: string;
  active: boolean;
};
export type EventDetails = EventSummary & {
  registrationCount: number;
  checkInCount: number;
  waitingCount?: number | null;
};
export type Registration = {
  id: string;
  name: string;
  state: string;
  checkedAt: string | null;
};
export type EventPhoto = {
  id: string;
  createdAt: string;
  subjectCount?: number;
  size: number;
};
export type EventPage<T> = { items: T[]; nextAfterId: string | null };
type Receipt = {
  status: string;
  checkedAt?: string;
  resourceId?: string;
  operationId: string;
};
type Input = Record<string, unknown>;

function invoke<T>(action: string, fields: Input, media = false) {
  return callCallable<Input, T>(media ? "mandatoEventMedia" : "mandatoEvents", {
    version: 1,
    action,
    ...fields,
  });
}

export async function eventPage<T>(
  action: "listRegistrations" | "listEvents" | "listPhotos",
  eventId: string,
  cursor: string | null,
) {
  const page = await invoke<EventPage<T>>(
    action,
    {
      ...(action === "listEvents" ? {} : { eventId }),
      ...(cursor ? { afterId: cursor } : {}),
      limit: action === "listPhotos" ? 12 : 10,
    },
    action === "listPhotos",
  );
  if (
    !Array.isArray(page.items) ||
    page.items.some(
      (item) => !item || typeof (item as { id: string }).id !== "string",
    )
  )
    throw new Error("Página inválida.");
  return page;
}

export async function eventDetails(eventId: string) {
  const result = await invoke<EventDetails>("getEvent", { eventId });
  if (
    result.id !== eventId ||
    !result.title ||
    !Number.isSafeInteger(result.registrationCount) ||
    !Number.isSafeInteger(result.checkInCount)
  )
    throw new Error("Evento indisponível.");
  return result;
}

export async function confirmEntry(
  eventId: string,
  registrationId: string,
  operationId: string,
) {
  let receipt: Receipt;
  try {
    receipt = await invoke<Receipt>("checkIn", {
      eventId,
      registrationId,
      operationId,
    });
  } catch (error) {
    if (!normalizeCallableError(error).isUncertain) throw error;
    receipt = await invoke<Receipt>("inspectOperation", { operationId });
  }
  if (
    receipt.status !== "completed" ||
    receipt.operationId !== operationId ||
    receipt.resourceId !== registrationId ||
    !receipt.checkedAt
  )
    throw new Error("Presença sem confirmação.");
  return receipt.checkedAt;
}

export async function photoLink(eventId: string, photoId: string) {
  const result = await invoke<{ url: string; expiresAt: string }>(
    "getPhotoLink",
    { eventId, photoId },
    true,
  );
  if (
    !result.url.startsWith("https://") ||
    !(Date.parse(result.expiresAt) > Date.now())
  )
    throw new Error("Link indisponível.");
  return result;
}

export async function exportEventReport(eventId: string): Promise<Blob> {
  const result = await invoke<{
    version: number; eventId: string; mime: string; base64: string; pages: number;
  }>("exportEventReport", { eventId }, true);
  if (
    result.version !== 1 || result.eventId !== eventId || result.mime !== "application/pdf" ||
    !Number.isSafeInteger(result.pages) || result.pages < 1 ||
    typeof result.base64 !== "string" || !result.base64.startsWith("JVBERi0") ||
    result.base64.length > 7_000_000
  ) throw new Error("Relatório indisponível.");
  const bytes = Uint8Array.from(atob(result.base64), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: result.mime });
}

export function prepareUpload(file: File, registrationIds: string[]) {
  if (
    !["image/jpeg", "image/png"].includes(file.type) ||
    !file.size ||
    file.size > 2097152
  )
    throw new Error("Selecione um arquivo JPEG ou PNG de até 2 MiB.");
  const operationId = generateOperationId();
  return async (eventId: string) => {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Arquivo indisponível."));
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.readAsDataURL(file);
    });
    const result = await invoke<{ status: string; photoId: string }>(
      "uploadPhoto",
      {
        eventId,
        operationId,
        registrationIds,
        base64,
        mime: file.type,
        subjectsDeclaration: registrationIds.length
          ? "listed_participants_only"
          : "no_identifiable_people",
      },
      true,
    );
    if (result.status !== "completed" || !result.photoId)
      throw new Error("Envio sem confirmação.");
    return result.photoId;
  };
}
