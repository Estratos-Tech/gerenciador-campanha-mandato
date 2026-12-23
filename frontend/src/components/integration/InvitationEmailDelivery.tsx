"use client";
import { SpatialButton } from "@/design-system";

import { useEffect, useState } from "react";
import { callCallable, generateOperationId, normalizeCallableError } from "@/lib/backend/callables";

type MailReceipt = { status: string; deliveryState?: "accepted" | "failed" | "delivery_unknown" };

export function useInvitationEmailDelivery(tenantId?: string, token?: string) {
  const [operationId, setOperationId] = useState<string | null>(null);
  const [state, setState] = useState("idle");
  const [message, setMessage] = useState("O convite ainda não foi enviado por e-mail.");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setOperationId(null);
    setState("idle");
    setMessage("O convite ainda não foi enviado por e-mail.");
  }, [tenantId, token]);

  async function send() {
    if (busy || !tenantId || !token) return;
    const id = operationId ?? generateOperationId();
    setOperationId(id);
    setBusy(true);
    try {
      const receipt = await callCallable<Record<string, unknown>, MailReceipt>("mandatoPlatformBilling",
        state === "uncertain"
          ? { version: 1, action: "inspectOperation", operationId: id }
          : { version: 1, action: "sendAdministratorInvitation", operationId: id, tenantId, token, origin: window.location.origin });
      if (receipt.status === "unknown") {
        setState("retry");
        setMessage("Não há recibo deste envio. Você pode repetir com o mesmo identificador.");
      } else if (receipt.deliveryState === "accepted") {
        setState("accepted");
        setMessage("O servidor de e-mail aceitou o convite para envio. Confira também spam e lixo eletrônico.");
      } else if (receipt.deliveryState === "failed") {
        setState("failed");
        setOperationId(null);
        setMessage("O convite não foi enviado. Confira a configuração do remetente e do SMTP antes de tentar novamente.");
      } else {
        setState("uncertain");
        setMessage("O resultado do envio ainda é incerto. Consulte o recibo antes de tentar outro envio; o link continua disponível para cópia.");
      }
    } catch (error) {
      const e = normalizeCallableError(error);
      setState(e.isUncertain ? "uncertain" : "retry");
      setMessage(e.isUncertain ? "Não foi possível confirmar o envio. Consulte o recibo para evitar duplicação." :
        e.reason === "EMAIL_RATE_LIMIT" ? "Aguarde um minuto entre tentativas de envio." :
        e.reason === "INVITATION_UNAVAILABLE" ? "Este convite não está mais disponível. Reemita o convite antes de enviar." :
        "Não foi possível enviar o convite. Confira a configuração de e-mail e tente novamente.");
    } finally { setBusy(false); }
  }

  return { state, message, busy, send };
}

export function InvitationEmailDelivery({ delivery, available = true }: {
  delivery: ReturnType<typeof useInvitationEmailDelivery>;
  available?: boolean;
}) {
  const { state, message, busy, send } = delivery;
  return <div className="flex flex-col gap-2">
    <p role="status" className="text-body-sm">{available ? message : "Reemita o convite para habilitar o envio por e-mail. O link é guardado somente durante esta sessão."}</p>
    <SpatialButton variant="primary" type="button" disabled={!available || busy || state === "accepted"} onClick={() => void send()}
      className="self-start px-3.5 py-2 rounded bg-light-primary-container text-light-on-primary-container text-label-sm disabled:opacity-50">
      {!available ? "Enviar convite por e-mail" : busy ? "Consultando envio..." : state === "uncertain" ? "Consultar envio do convite" :
        state === "accepted" ? "Convite aceito pelo servidor de e-mail" : "Enviar convite por e-mail"}
    </SpatialButton>
    {available && typeof window !== "undefined" && ["127.0.0.1", "localhost"].includes(window.location.hostname) &&
      <p className="text-body-sm text-light-on-surface-variant">Este link local deve ser aberto no mesmo computador em que o sistema está rodando.</p>}
  </div>;
}
