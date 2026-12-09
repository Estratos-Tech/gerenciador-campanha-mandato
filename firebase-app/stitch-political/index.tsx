import { NewLeaderPage } from "./new-leader";
import { StitchSelfPage } from "../stitch-office-pages";
import { EventWorkspace } from "./event-workspace";
import { SurveysPage, PublicSurveyPage } from "./surveys";
import { useLocation } from "react-router-dom";
import { LeaderProfile, ReceptionPage } from "./political";
import { PublicRegistrationPage } from "./events";
import { PublicOperationalSurvey } from "./operational-surveys";
import { BriefsPage } from "./briefs";
import { Empty, stitchColorVariables } from "./ui";
import { hasGrant } from "../../lib/mandato-workbench";
import type { ContractSource, WorkbenchScope } from "../../lib/mandato-workbench";
export function PoliticalSuite({
  page,
  source,
  scope,
  onDenied = () => {},
  preview = true,
}: {
  page: string;
  source: ContractSource;
  scope: WorkbenchScope;
  onDenied?: () => void;
  preview?: boolean;
}) {
  const location = useLocation(),
    params = new URLSearchParams(location.search),
    leaderId = params.get("leader");
  return (
    <div className="sp-suite" style={stitchColorVariables}>
      {page === "nova" ? (
        <NewLeaderPage source={source} scope={scope} />
      ) : page === "qr" ? (
        <div className="sp-personal-profile">
          <StitchSelfPage
            tenantId={scope.tenantId}
            actorUid={scope.uid}
            permissions={scope.permissions}
            onDenied={onDenied}
          />
        </div>
      ) : page === "perfil" ? (
        leaderId ? (
          <LeaderProfile key={leaderId} id={leaderId} source={source} scope={scope} />
        ) : (
          <Empty title="Selecione uma liderança">Abra o perfil pelo Carômetro.</Empty>
        )
      ) : page === "recepcao" ? (
        <ReceptionPage source={source} scope={scope} />
      ) : [
          "eventos",
          "agenda",
          "portaria",
          "acervo",
          "comunicacao",
          "qr-evento",
          "detalhe",
        ].includes(page) ? (
        hasGrant(scope, "politica.eventos.read") ? (
          <EventWorkspace mode={page} source={source} scope={scope}
            surveyPath="/eventos/pesquisas" preview={preview} />
        ) : (
          <Empty title="Consulta de eventos indisponível">
            Este acesso precisa da permissão de leitura de eventos para selecionar um evento
            autorizado.
          </Empty>
        )
      ) : page === "relatorios" || page === "territorio" ? (
        <BriefsPage source={source} scope={scope} territorial={page === "territorio"} />
      ) : page === "conferencia" ? (
        <BriefsPage source={source} scope={scope} coach />
      ) : page === "pesquisas" ? (
        <SurveysPage source={source} scope={scope} preview={preview} />
      ) : page === "pesquisa-publica" ? (
        <PublicSurveyPage source={source} preview={preview} />
      ) : page === "avaliacao-publica" ? (
        <PublicOperationalSurvey key={location.search} source={source} preview={preview} />
      ) : page === "inscricao" ? (
        <PublicRegistrationPage key={location.search} source={source} preview={preview} />
      ) : (
        <Empty title="Etapa com contrato pendente">
          A implementação deste recorte exige operações versionadas e dados autorizados próprios.
        </Empty>
      )}
      {preview && <p className="sp-preview-note">
        Prévia TEST · dados sintéticos, operações somente nesta sessão.
      </p>}
    </div>
  );
}
