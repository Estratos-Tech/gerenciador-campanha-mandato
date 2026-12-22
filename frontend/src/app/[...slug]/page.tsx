import { notFound } from "next/navigation";
import { ScreenRouter } from "@/components/ScreenRouter";
import { resolveCatchAllRoute } from "@/lib/navigation";
import { BudgetRoute } from "@/components/BudgetRoute";

export default async function DynamicScreenPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const resolved = resolveCatchAllRoute(slug);

  if (!resolved) {
    notFound();
  }

  const screen = <ScreenRouter slug={resolved.viewKey} routeParams={resolved.params} />;
  const dashboard = resolved.viewKey === "dashboard-executivo";
  if (dashboard || resolved.viewKey === "consulta-emendas") {
    return <BudgetRoute dashboard={dashboard}>{screen}</BudgetRoute>;
  }
  return screen;
}
