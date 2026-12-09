import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";
import type { BillingRequest, PlatformBillingSource, PlatformPlan } from "@/lib/mandato-platform-billing-design";

async function call<T>(request: BillingRequest): Promise<T> {
  const response = await httpsCallable<BillingRequest, T>(functions, "mandatoPlatformBilling")(request);
  return response.data;
}

export const mandatoPlatformBillingSource: PlatformBillingSource = {
  call,
  async listPlans() {
    const response = await call<{ version: 1; items: PlatformPlan[] }>({ version: 1, action: "listPlans" });
    if (response.version !== 1 || !Array.isArray(response.items)) throw new Error("Resposta inválida ao consultar planos.");
    return response.items;
  },
};

