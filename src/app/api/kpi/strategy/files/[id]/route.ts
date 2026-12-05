import { adminError, adminGate } from "@/lib/auth/admin-gate";
import { auditStrategyFileDownload } from "@/lib/auth/audit";
import { requestMeta } from "@/lib/auth/request";
import {
  contentTypeOf,
  downloadHeaders,
  STRATEGY_MESSAGES,
  strategyNotConfigured,
  strategyStoreFailure,
} from "@/lib/kpi/strategy-api";
import { getStoredFile, type StoredStrategyFile } from "@/lib/kpi/strategy-store";

/**
 * GET /api/kpi/strategy/files/{id}   (admin only — the hospital's sheets
 * may contain staff names)
 * -> 200 the original uploaded file, byte for byte, as an attachment
 *    (Thai name via RFC 5987 `filename*`, type from the extension .xlsx /
 *    .csv), `private, no-store`, `nosniff`
 *    404 unknown id, 401/403/429 gate, 503 database not configured / down.
 * Audited (file id + name, never the contents).
 */

const ROUTE = "api/kpi/strategy/files";

function parseId(raw: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const gate = await adminGate(ROUTE);
  if (!gate.ok) return gate.response;
  const notConfigured = strategyNotConfigured();
  if (notConfigured) return notConfigured;

  const id = parseId((await params).id);
  if (id === null) return adminError(404, STRATEGY_MESSAGES.fileNotFound);

  let file: StoredStrategyFile | null;
  try {
    file = await getStoredFile(id);
  } catch (err) {
    return strategyStoreFailure(ROUTE, err);
  }
  if (!file) return adminError(404, STRATEGY_MESSAGES.fileNotFound);

  auditStrategyFileDownload({
    actor: gate.admin.username,
    actorName: gate.admin.name,
    fileId: file.id,
    fileName: file.name,
    versionId: file.datasetId,
    meta: requestMeta(request.headers),
  });
  const ext = file.name.toLowerCase().endsWith(".csv") ? "csv" : "xlsx";
  return new Response(new Uint8Array(file.content), {
    headers: downloadHeaders(
      file.name,
      `strategy-file-${file.id}.${ext}`,
      contentTypeOf(file.name),
      file.content.byteLength,
    ),
  });
}
