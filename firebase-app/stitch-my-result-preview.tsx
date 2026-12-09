import '@/components/stitch/my-result.css';
// The TEST preview keeps the election interactions while the C02 destination is undefined.
// The legacyMock graph replaces Firebase, TSE and Instagram calls with synthetic fixtures.
// @ts-expect-error Vite preview module graph
import { ElectionResultsView } from '../app/election-results-view?legacyMock';
// @ts-expect-error Vite preview module graph
import { InstagramAnalyticsSettings } from '../app/instagram-analytics-settings?legacyMock';

export function StitchMyResultPreview() {
  return <div className="stitch-my-result" data-testid="stitch-my-result-preview">
    <p role="status" className="stitch-my-result-fixture">PRÉVIA TEST · dados eleitorais e sociais sintéticos · destino C02 ainda não definido</p>
    <ElectionResultsView
      mandate
      personalized
      syntheticPreview
      initialOfficeCode="6"
      initialUf="sp"
      initialCandidateNumber="1000"
      candidateName="Candidatura A"
      campaignCost={240000}
      title="Meu Resultado"
      description="Exemplo do resultado eleitoral do candidato vinculado ao gabinete, com recortes simulados por município."
    />
    <InstagramAnalyticsSettings mode="analytics" consoleView />
  </div>;
}
