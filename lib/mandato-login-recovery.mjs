/** Explicit activation recovery after a read-only C01 denial; never turns failures into access. */
export async function resolveAccessWithActivation({ readAccess, resumeActivation, currentUser }) {
  try { return await readAccess(); }
  catch (original) {
    if (original?.details?.reason !== 'TENANT_UNAVAILABLE' || currentUser()?.emailVerified !== true) throw original;
    try { await resumeActivation(); }
    catch (failure) {
      const ineligible = new Set(['ACTION_FORBIDDEN','TENANT_UNAVAILABLE','POLICY_UNAVAILABLE','INVITATION_IDENTITY_MISMATCH','ONBOARDING_INCOMPLETE']);
      if (ineligible.has(failure?.details?.reason)) throw original;
      throw failure;
    }
    return readAccess();
  }
}
