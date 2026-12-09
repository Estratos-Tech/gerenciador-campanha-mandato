import { withFeedbackFixture } from "./feedback-source";
import { createContractFixture } from "../../tests/fixtures/mandato-contract-source";
import leaders from "../../app/stitch-test/leaders.json";
import { failure, type ContractSource, WorkbenchScope, Leader } from "../../lib/mandato-workbench";
/** Fixture lifetime follows the authenticated shell, not an individual page. */
export function createPoliticalSuiteSource(
  scope: WorkbenchScope,
  onDenied?: () => void,
): ContractSource {
  const source = withFeedbackFixture(
    createContractFixture(scope, "", structuredClone(leaders) as Leader[]).source,
    scope,
  );
  return {
    async request(service, input) {
      try {
        return await source.request(service, input);
      } catch (e) {
        if (failure(e).denied) onDenied?.();
        throw e;
      }
    },
  };
}
