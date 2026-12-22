import { Suspense, type ReactNode } from "react";
import { serverBudgetRead } from "@/lib/server-budget-read";
import { BudgetFirstPage } from "./BudgetFirstPage";
import { LoadingIndicator } from "./ui/LoadingIndicator";

type Props = { dashboard: boolean; children: ReactNode };

async function FirstRead({ dashboard, children }: Props) {
  const first = await serverBudgetRead(dashboard);
  return first ? <BudgetFirstPage first={first}>{children}</BudgetFirstPage> : children;
}

export function BudgetRoute(props: Props) {
  return (
    <Suspense fallback={<LoadingIndicator fullScreen>Carregando orçamento…</LoadingIndicator>}>
      <FirstRead {...props} />
    </Suspense>
  );
}
