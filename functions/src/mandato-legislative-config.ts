import { defineBoolean } from "firebase-functions/params";
export const mandatoLegislativeEnabled = defineBoolean("MANDATO_LEGISLATIVE_ENABLED", {
  default: false,
});
