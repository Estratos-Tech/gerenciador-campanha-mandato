"use client";
import { useRef, useState } from "react";
import { BackendCallableError } from "./callables";
import {
  eventError,
  executeEvent,
  inspectEventOperation,
  type EventCommand,
  type EventReceipt,
} from "./events";

/** Keeps the exact immutable command until an uncertain result has been reconciled. */
export function useEventOperation(onComplete: (receipt: EventReceipt) => void | Promise<void>) {
  const [pending, setPending] = useState<EventCommand | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const busyRef = useRef(false);
  const pendingRef = useRef<EventCommand | null>(null);
  async function complete(command: EventCommand, inspect = false) {
    if (
      busyRef.current ||
      (pendingRef.current && pendingRef.current.operationId !== command.operationId)
    )
      return;
    busyRef.current = true;
    pendingRef.current = command;
    setBusy(true);
    setError(null);
    setErrorReason(null);
    setPending(command);
    try {
      const receipt = inspect
        ? await inspectEventOperation(command.operationId, command)
        : await executeEvent(command);
      if (!receipt) {
        setError("Ainda não há recibo. Repita o mesmo pedido para concluir com segurança.");
        return;
      }
      pendingRef.current = null;
      setPending(null);
      await onComplete(receipt);
    } catch (issue) {
      if (!(issue instanceof BackendCallableError) || !issue.isUncertain) {
        pendingRef.current = null;
        setPending(null);
      }
      setErrorReason(issue instanceof BackendCallableError ? issue.reason : null);
      setError(eventError(issue));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return {
    pending,
    busy,
    error,
    errorReason,
    clearError: () => {
      setError(null);
      setErrorReason(null);
    },
    run: (command: EventCommand) => complete(command),
    reconcile: () => pending && complete(pending, true),
    retry: () => pending && complete(pending),
  };
}
