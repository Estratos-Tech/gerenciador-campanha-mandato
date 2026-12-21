import { BudgetRoute } from "@/components/BudgetRoute";
import { ScreenRouter } from "@/components/ScreenRouter";

export default function HomePage() {
  return <BudgetRoute dashboard><ScreenRouter slug="dashboard-executivo" /></BudgetRoute>;
}
