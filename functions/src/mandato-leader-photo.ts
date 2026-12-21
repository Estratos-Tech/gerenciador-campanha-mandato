import { createHash } from "node:crypto";
import { HttpsError } from "firebase-functions/v2/https";
import { privateMandatoBucket } from "./mandato-private-storage";

export function decodeLeaderPhoto(value: unknown) {
  if (typeof value !== "string" || value.length > 2_800_000)
    throw new HttpsError("invalid-argument", "Foto inválida.");
  const bytes = Buffer.from(value, "base64");
  if (
    bytes.length > 2 * 1024 * 1024 ||
    bytes.length < 4 ||
    bytes.toString("base64") !== value ||
    bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
  )
    throw new HttpsError(
      "invalid-argument",
      "Informe uma foto JPEG de até 2 MB.",
    );
  return { bytes, hash: createHash("sha256").update(bytes).digest("hex") };
}

export const leaderPhotoStore = {
  async put(path: string, bytes: Buffer, hash: string) {
    const file = privateMandatoBucket().file(path);
    try {
      await file.save(bytes, {
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: {
          contentType: "image/jpeg",
          cacheControl: "private, no-store",
          metadata: { sha256: hash },
        },
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 412) throw error;
    }
    const [meta] = await file.getMetadata();
    if (
      !meta.generation ||
      meta.metadata?.sha256 !== hash ||
      Number(meta.size) !== bytes.length
    )
      throw new HttpsError(
        "failed-precondition",
        "Foto incompatível com o envio.",
      );
    return String(meta.generation);
  },
  async remove(path: string, generation: string) {
    await privateMandatoBucket()
      .file(path, { generation })
      .delete({ ignoreNotFound: true });
  },
  async read(path: string, generation: string) {
    const [bytes] = await privateMandatoBucket()
      .file(path, { generation })
      .download();
    return bytes.toString("base64");
  },
};
