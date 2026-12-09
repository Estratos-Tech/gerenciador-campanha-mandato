import { getApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import { HttpsError } from "firebase-functions/v2/https";

/** Private artifacts must stay in the configured bucket of this Firebase project. */
export function privateMandatoBucket() {
  const project =
    getApp().options.projectId ?? process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;
  const bucket = getStorage().bucket();
  if (
    !project ||
    ![`${project}.appspot.com`, `${project}.firebasestorage.app`].includes(bucket.name)
  )
    throw new HttpsError(
      "failed-precondition",
      "Bucket privado não corresponde ao projeto autorizado.",
    );
  return bucket;
}
