import { adminError, adminMutationGate } from "@/lib/auth/admin-gate";
import { auditStrategyDataset } from "@/lib/auth/audit";
import { authJson, requestMeta } from "@/lib/auth/request";
import { errorCode, getStrategyBase } from "@/lib/kpi/strategy";
import {
  buildImportNote,
  invalidateStrategyCache,
  STRATEGY_MESSAGES,
  strategyNotConfigured,
  strategyStoreFailure,
} from "@/lib/kpi/strategy-api";
import {
  applyImport,
  MAX_FILE_BYTES,
  MAX_FILES,
  parseSheets,
  previewImport,
  readUploadedFiles,
} from "@/lib/kpi/strategy-import";
import type {
  ImportParseResult,
  ImportPreview,
  StrategyVersionInfo,
} from "@/lib/kpi/strategy-import-types";
import { insertVersion } from "@/lib/kpi/strategy-store";
import type { StrategyDashboardData } from "@/lib/kpi/strategy-types";

/**
 * POST /api/kpi/strategy/import   (admin only, same-origin)
 *   multipart/form-data: files (1..MAX_FILES, each <= MAX_FILE_BYTES,
 *   total <= 15 MB), action = "preview" | "commit"
 * -> preview: 200 { preview: ImportPreview }
 *    commit:  200 { version: StrategyVersionInfo, preview }
 *             422 { error, preview } when !preview.canCommit
 *             409 the active version changed since the base was read
 *    400 bad form, 411 no Content-Length, 413 too large, 422 unreadable
 *    files, 401/403/429 gate, 503 ERP database not configured / down.
 * Commit re-parses the uploaded files on the server (a client-sent
 * dataset is never accepted), stores a new active version, expires the
 * /strategy cache tag and writes an audit record (file names only).
 * Commit also keeps the original uploaded files (erp.strategy_file, in the
 * same transaction as the version; admin download via
 * /api/kpi/strategy/files/{id}). File contents are never logged.
 * `private, no-store`.
 */

const ROUTE = "api/kpi/strategy/import";
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;
// multipart boundaries / part headers / the `action` field
const MULTIPART_OVERHEAD = 64 * 1024;
const MAX_NAME = 200;

type Action = "preview" | "commit";

interface Upload {
  name: string;
  bytes: Uint8Array;
}

function cleanFileName(name: string): string {
  // Base name only (some browsers send a path), no control characters.
  const base = name.split(/[\\/]/).pop() ?? "";
  return base.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, MAX_NAME) || "ไม่ระบุชื่อ";
}

/** Validated uploads + action, or an error response. */
async function readForm(
  request: Request,
): Promise<{ ok: true; action: Action; uploads: Upload[] } | { ok: false; response: Response }> {
  const fail = (status: number, error: string) => ({
    ok: false as const,
    response: adminError(status, error),
  });

  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(type)) return fail(400, STRATEGY_MESSAGES.notMultipart);
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null) return fail(411, STRATEGY_MESSAGES.lengthRequired);
  const declared = Number(lengthHeader);
  if (!Number.isFinite(declared) || declared < 0) return fail(400, STRATEGY_MESSAGES.badBody);
  if (declared > MAX_TOTAL_BYTES + MULTIPART_OVERHEAD) return fail(413, STRATEGY_MESSAGES.tooLarge);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, STRATEGY_MESSAGES.badBody);
  }

  const action = form.get("action");
  if (action !== "preview" && action !== "commit") return fail(400, STRATEGY_MESSAGES.badAction);

  const entries = form.getAll("files");
  const files = entries.filter((e): e is File => typeof e !== "string");
  if (files.length !== entries.length) return fail(400, STRATEGY_MESSAGES.badBody);
  if (files.length === 0) return fail(400, STRATEGY_MESSAGES.noFiles);
  if (files.length > MAX_FILES) return fail(400, STRATEGY_MESSAGES.tooManyFiles(MAX_FILES));

  let total = 0;
  for (const file of files) {
    const name = cleanFileName(file.name);
    if (file.size === 0) return fail(400, STRATEGY_MESSAGES.emptyFile(name));
    if (file.size > MAX_FILE_BYTES) {
      return fail(413, STRATEGY_MESSAGES.fileTooLarge(name, Math.round(MAX_FILE_BYTES / 1024 / 1024)));
    }
    total += file.size;
  }
  if (total > MAX_TOTAL_BYTES) return fail(413, STRATEGY_MESSAGES.tooLarge);

  const uploads: Upload[] = [];
  for (const file of files) {
    uploads.push({ name: cleanFileName(file.name), bytes: new Uint8Array(await file.arrayBuffer()) });
  }
  return { ok: true, action, uploads };
}

export async function POST(request: Request): Promise<Response> {
  const gate = await adminMutationGate(request, ROUTE);
  if (!gate.ok) return gate.response;
  const notConfigured = strategyNotConfigured();
  if (notConfigured) return notConfigured;

  const form = await readForm(request);
  if (!form.ok) return form.response;
  const { action, uploads } = form;

  // Parse (CPU only, no database). Never trust a client-sent dataset:
  // commit parses the uploaded files again here.
  let parsed: ImportParseResult;
  try {
    const read = await readUploadedFiles(uploads);
    const result = parseSheets(read.sheets);
    parsed = { ...result, issues: [...read.issues, ...result.issues] };
  } catch (err) {
    console.error(`[${ROUTE}] parse failed (${errorCode(err)})`);
    return adminError(422, STRATEGY_MESSAGES.parseFailed);
  }

  let base: StrategyDashboardData;
  try {
    base = await getStrategyBase();
  } catch (err) {
    return strategyStoreFailure(ROUTE, err);
  }

  let preview: ImportPreview;
  let next: StrategyDashboardData | null = null;
  try {
    preview = previewImport(base, parsed);
    if (action === "commit" && preview.canCommit) next = applyImport(base, parsed);
  } catch (err) {
    console.error(`[${ROUTE}] merge failed (${errorCode(err)})`);
    return adminError(422, STRATEGY_MESSAGES.parseFailed);
  }

  if (action === "preview") return authJson({ preview });
  if (!next) return authJson({ error: STRATEGY_MESSAGES.cannotCommit, preview }, 422);

  const fileNames = uploads.map((u) => u.name);
  let version: StrategyVersionInfo;
  try {
    // The exact bytes that were parsed are kept with the version (same transaction).
    version = await insertVersion({
      data: next,
      fileNames,
      files: uploads,
      note: buildImportNote(preview),
      kind: "import",
      createdBy: gate.admin.name || gate.admin.username,
      expectedActiveId: base.source.kind === "import" ? (base.source.versionId ?? null) : null,
    });
  } catch (err) {
    return strategyStoreFailure(ROUTE, err);
  }

  invalidateStrategyCache();
  auditStrategyDataset({
    action: "strategy_import",
    actor: gate.admin.username,
    actorName: gate.admin.name,
    versionId: version.id,
    fileNames,
    meta: requestMeta(request.headers),
  });
  return authJson({ version, preview });
}
