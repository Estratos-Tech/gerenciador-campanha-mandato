import { createHash } from "node:crypto";
import { HttpsError } from "firebase-functions/v2/https";
import { privateMandatoBucket } from "./mandato-private-storage";

export type ExportArtifact = {
  generation: string;
  sha256: string;
  size: number;
  mime: string;
  jobId: string;
  sourceContentHash: string;
  pages?: number;
};
export type BriefExportStore = {
  inspect(path: string): Promise<ExportArtifact | null>;
  put(
    path: string,
    bytes: Buffer,
    metadata: { mime: string; jobId: string; sourceContentHash: string; pages?: number },
  ): Promise<ExportArtifact>;
  sign(
    path: string,
    generation: string,
    expiresAt: number,
    filename: string,
    mime: string,
  ): Promise<string>;
};
export const briefExportStorage: BriefExportStore = {
  async inspect(path) {
    let metadata;
    try {
      [metadata] = await privateMandatoBucket().file(path).getMetadata();
    } catch (error) {
      if ((error as { code?: number }).code === 404) return null;
      throw error;
    }
    const own = metadata.metadata ?? {};
    return {
      generation: String(metadata.generation ?? ""),
      sha256: String(own.sha256 ?? ""),
      size: Number(metadata.size),
      mime: String(metadata.contentType ?? ""),
      jobId: String(own.jobId ?? ""),
      sourceContentHash: String(own.sourceContentHash ?? ""),
      ...(own.pages !== undefined ? { pages: Number(own.pages) } : {}),
    };
  },
  async put(path, bytes, metadata) {
    const file = privateMandatoBucket().file(path),
      sha256 = createHash("sha256").update(bytes).digest("hex");
    try {
      await file.save(bytes, {
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: {
          contentType: metadata.mime,
          cacheControl: "private, no-store",
          metadata: {
            sha256,
            jobId: metadata.jobId,
            sourceContentHash: metadata.sourceContentHash,
            ...(metadata.pages !== undefined ? { pages: String(metadata.pages) } : {}),
          },
        },
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 412) throw error;
    }
    const artifact = await briefExportStorage.inspect(path);
    if (!artifact) throw new HttpsError("unavailable", "Arquivo da exportação indisponível.");
    return artifact;
  },
  async sign(path, generation, expiresAt, filename, mime) {
    const [url] = await privateMandatoBucket()
      .file(path)
      .getSignedUrl({
        version: "v4",
        action: "read",
        expires: expiresAt,
        responseDisposition: `attachment; filename="${filename}"`,
        responseType: mime,
        queryParams: { generation },
      });
    return url;
  },
};
