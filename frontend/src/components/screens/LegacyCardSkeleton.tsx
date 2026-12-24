import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

export function LegacyCardSkeleton({ compact = false }: { compact?: boolean }) {
  return <LoadingIndicator compact={compact}>Carregando emenda…</LoadingIndicator>;
}
