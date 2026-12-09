import '@/app/election-results-stitch.css';
// The TEST graph replaces Firebase and TSE calls with synthetic fixtures.
// @ts-expect-error Vite preview module graph
import { ElectionResultsView } from '../app/election-results-view?legacyMock';

export function StitchElectionResultsPreview() {
  return <div data-testid="stitch-election-results-preview">
    <p role="status" className="stitch-election-fixture">PRÉVIA TEST · dados eleitorais sintéticos · destino C02 ainda não definido</p>
    <ElectionResultsView
      mandate
      syntheticPreview
      initialOfficeCode="6"
      initialUf="df"
      title="Resultados Eleitorais"
      description="Consulte candidaturas, totais e distribuição por local de votação nesta demonstração. A operação real continua na rota legada autorizada."
    />
  </div>;
}
