import { notFound } from "next/navigation";
import { ScreenRouter } from "@/components/ScreenRouter";
import { resolveCatchAllRoute } from "@/lib/navigation";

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

  return <ScreenRouter slug={resolved.viewKey} routeParams={resolved.params} />;
}
