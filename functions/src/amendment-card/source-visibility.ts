/** FNDE has no active connector. Its old placeholders are not source health or pending consultations. */
export function isDisplayedAmendmentSource(source: string) {
  return source !== "fnde" && source !== "simec-fnde";
}
