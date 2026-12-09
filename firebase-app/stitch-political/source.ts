import { withFeedbackFixture } from "./feedback-source";
import { withOperationalSurveyFixture } from "./operational-survey-source";
import { createContractFixture } from "../../tests/fixtures/mandato-contract-source";
import leaders from "../../app/stitch-test/leaders.json";
import { failure, type ContractSource, WorkbenchScope, Leader } from "../../lib/mandato-workbench";
/** Fixture lifetime follows the authenticated shell, not an individual page. */
export function createPoliticalSuiteSource(
  scope: WorkbenchScope,
  onDenied?: () => void,
): ContractSource {
  const source = withOperationalSurveyFixture(withFeedbackFixture(
    createContractFixture(scope, "", structuredClone(leaders) as Leader[]).source, scope), scope);
  let holdInvite = false;
  let rejectInvite: ((reason: unknown) => void) | null = null;
  if (import.meta.env.MODE === 'test' && typeof window !== 'undefined') {
    (window as unknown as { __stitchTestSurveyRevocation?: {
      arm: () => void; pending: () => boolean; deny: () => void;
    } }).__stitchTestSurveyRevocation = {
      arm: () => { holdInvite = true; },
      pending: () => rejectInvite !== null,
      deny: () => {
        (window as unknown as { __stitchTestC08Revoked?: boolean }).__stitchTestC08Revoked = true;
        rejectInvite?.({ code: 'functions/permission-denied' }); rejectInvite = null;
      },
    };
  }
  return {
    async request(service, input) {
      try {
        if (holdInvite && service === 'surveys' && input.action === 'createSurveyInvite') {
          holdInvite = false;
          await new Promise<never>((_resolve, reject) => { rejectInvite = reject; });
        }
        return await source.request(service, input);
      } catch (e) {
        if (failure(e).denied) onDenied?.();
        throw e;
      }
    },
  };
}
