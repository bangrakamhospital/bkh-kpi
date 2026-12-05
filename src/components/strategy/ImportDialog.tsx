"use client";

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  RotateCcw,
  Save,
  SearchCheck,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import type {
  ImportIssue,
  ImportPreview,
  StrategySourceInfo,
  StrategyVersionInfo,
} from "@/lib/kpi/strategy-import-types";
import { DetailDialog } from "./DetailDialog";
import {
  formatFileSize,
  formatThaiDateTime,
  IMPORT_ACCEPT,
  isAllowedImportFile,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_FILES,
  MAX_IMPORT_TOTAL_BYTES,
  strategyApi,
} from "./import-client";
import {
  buttonClass,
  CodeChip,
  mutedClass,
  Pill,
  primaryButtonClass,
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
} from "./ui";

const disabledClass = "disabled:cursor-not-allowed disabled:opacity-60";
const sectionTitleClass = "flex items-center gap-1.5 text-sm font-bold text-brand-800 dark:text-brand-200";
const iconCls = "h-4 w-4 shrink-0";

/**
 * Admin dialog on /strategy: upload the hospital's KPI / HA sheets,
 * preview what changes, commit a new dataset version, or switch back to
 * an earlier version. Uses the shared DetailDialog shell (native <dialog>:
 * focus trap, Esc, focus return). The body unmounts when closed, so every
 * open starts clean.
 */
export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <DetailDialog
      open={open}
      onClose={onClose}
      badge="อัปเดตข้อมูลแดชบอร์ด"
      title="นำเข้าไฟล์เพื่อปรับปรุงข้อมูลตัวชี้วัดและมาตรฐาน HA"
      meta="อัปโหลดไฟล์ Excel (.xlsx) หรือ CSV (.csv) เมื่อมีการบันทึกผลการดำเนินงานรอบใหม่"
    >
      <ImportDialogBody />
    </DetailDialog>
  );
}

type Phase = "idle" | "previewing" | "previewed" | "committing" | "done";

function versionKindLabel(v: StrategyVersionInfo): string {
  if (v.kind === "restore") return `คืนค่าจากชุด #${v.restoredFrom ?? "-"}`;
  if (v.kind === "baseline") return "ข้อมูลตั้งต้น";
  return "นำเข้า";
}

function issueLocation(i: ImportIssue): string {
  return [i.fileName, i.sheetName, i.row ? `แถว ${i.row}` : ""].filter(Boolean).join(" › ");
}

function ImportDialogBody() {
  const router = useRouter();
  const { markLoggedOut } = useAuth();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [confirmCommit, setConfirmCommit] = useState(false);

  const [versions, setVersions] = useState<StrategyVersionInfo[] | null>(null);
  const [source, setSource] = useState<StrategySourceInfo | null>(null);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [confirmRestoreId, setConfirmRestoreId] = useState<number | null>(null);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [confirmBaseline, setConfirmBaseline] = useState(false);
  const [restoringBaseline, setRestoringBaseline] = useState(false);

  const busy = phase === "previewing" || phase === "committing" || restoringId !== null || restoringBaseline;

  // Abort an in-flight request when the dialog closes.
  useEffect(() => () => abortRef.current?.abort(), []);

  const newSignal = () => {
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    return abortRef.current.signal;
  };

  // Version history: loaded on open and again after a commit / restore.
  const [versionsKey, setVersionsKey] = useState(0);
  const loadVersions = () => setVersionsKey((k) => k + 1);

  useEffect(() => {
    const controller = new AbortController();
    strategyApi<{ versions: StrategyVersionInfo[]; source: StrategySourceInfo }>(
      "/api/kpi/strategy/versions",
      { signal: controller.signal },
    )
      .then((res) => {
        if (res.ok) {
          setVersions(res.data.versions);
          setSource(res.data.source);
          setVersionsError(null);
        } else {
          if (res.status === 401) markLoggedOut();
          setVersionsError(res.error);
        }
        setVersionsLoading(false);
      })
      .catch(() => {
        // aborted (dialog closed)
      });
    return () => controller.abort();
  }, [versionsKey, markLoggedOut]);

  function addFiles(list: FileList | File[]) {
    const errors: string[] = [];
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!isAllowedImportFile(f.name)) {
        errors.push(`${f.name}: รองรับเฉพาะไฟล์ .xlsx หรือ .csv`);
      } else if (f.size > MAX_IMPORT_FILE_BYTES) {
        errors.push(`${f.name}: ขนาดเกิน ${formatFileSize(MAX_IMPORT_FILE_BYTES)}`);
      } else if (next.some((x) => x.name === f.name && x.size === f.size)) {
        continue;
      } else if (next.length >= MAX_IMPORT_FILES) {
        errors.push(`${f.name}: เลือกได้สูงสุด ${MAX_IMPORT_FILES} ไฟล์ต่อครั้ง`);
      } else if (next.reduce((s, x) => s + x.size, 0) + f.size > MAX_IMPORT_TOTAL_BYTES) {
        errors.push(`${f.name}: ขนาดรวมทุกไฟล์เกิน ${formatFileSize(MAX_IMPORT_TOTAL_BYTES)}`);
      } else {
        next.push(f);
      }
    }
    setFileErrors(errors);
    if (next.length !== files.length) resetPreview(next);
  }

  function resetPreview(nextFiles: File[]) {
    setFiles(nextFiles);
    setPreview(null);
    setError(null);
    setConfirmCommit(false);
    setPhase("idle");
    setStatus(nextFiles.length ? `เลือกไฟล์แล้ว ${nextFiles.length} ไฟล์` : "");
  }

  function onDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  }

  function formOf(action: "preview" | "commit"): FormData {
    const form = new FormData();
    for (const f of files) form.append("files", f, f.name);
    form.append("action", action);
    return form;
  }

  async function runPreview() {
    setPhase("previewing");
    setError(null);
    setConfirmCommit(false);
    setStatus("กำลังตรวจสอบไฟล์…");
    try {
      const res = await strategyApi<{ preview: ImportPreview }>("/api/kpi/strategy/import", {
        method: "POST",
        form: formOf("preview"),
        signal: newSignal(),
      });
      if (res.ok) {
        setPreview(res.data.preview);
        setPhase("previewed");
        setStatus(
          res.data.preview.canCommit
            ? `ตรวจสอบเสร็จ พบข้อมูลที่นำเข้าได้ ${res.data.preview.blocks.length} ส่วน`
            : "ตรวจสอบเสร็จ แต่ยังบันทึกไม่ได้ กรุณาดูรายการปัญหา",
        );
      } else {
        if (res.status === 401) markLoggedOut();
        setPreview(res.body?.preview ?? null);
        setPhase(res.body?.preview ? "previewed" : "idle");
        setError(res.error);
        setStatus("");
      }
    } catch {
      // aborted
    }
  }

  async function runCommit() {
    setPhase("committing");
    setError(null);
    setStatus("กำลังบันทึกข้อมูล…");
    try {
      const res = await strategyApi<{ version: StrategyVersionInfo; preview: ImportPreview }>(
        "/api/kpi/strategy/import",
        { method: "POST", form: formOf("commit"), signal: newSignal() },
      );
      setConfirmCommit(false);
      if (res.ok) {
        setPhase("done");
        setFiles([]);
        setPreview(null);
        setStatus(
          `บันทึกข้อมูลเรียบร้อยแล้ว (ชุดที่ ${res.data.version.id}) แดชบอร์ดแสดงข้อมูลชุดใหม่แล้ว`,
        );
        router.refresh();
        loadVersions();
      } else {
        if (res.status === 401) markLoggedOut();
        if (res.body?.preview) setPreview(res.body.preview);
        setPhase("previewed");
        setError(res.error);
        setStatus("");
      }
    } catch {
      // aborted
    }
  }

  async function runRestore(id: number) {
    setRestoringId(id);
    setError(null);
    setStatus(`กำลังเปลี่ยนไปใช้ข้อมูลชุดที่ ${id}…`);
    try {
      const res = await strategyApi<{ version: StrategyVersionInfo }>(
        "/api/kpi/strategy/versions/restore",
        { method: "POST", json: { id }, signal: newSignal() },
      );
      setConfirmRestoreId(null);
      setRestoringId(null);
      if (res.ok) {
        setStatus(`เปลี่ยนไปใช้ข้อมูลชุดที่ ${id} เรียบร้อยแล้ว แดชบอร์ดแสดงข้อมูลชุดนี้แล้ว`);
        router.refresh();
        loadVersions();
      } else {
        if (res.status === 401) markLoggedOut();
        setError(res.error);
        setStatus("");
      }
    } catch {
      // aborted
    }
  }

  async function runRestoreBaseline() {
    setRestoringBaseline(true);
    setError(null);
    setStatus("กำลังเปลี่ยนไปใช้ข้อมูลตั้งต้น…");
    try {
      const res = await strategyApi<{ version: StrategyVersionInfo }>(
        "/api/kpi/strategy/versions/baseline",
        { method: "POST", json: {}, signal: newSignal() },
      );
      setConfirmBaseline(false);
      setRestoringBaseline(false);
      if (res.ok) {
        setStatus("เปลี่ยนไปใช้ข้อมูลตั้งต้นเรียบร้อยแล้ว แดชบอร์ดแสดงข้อมูลตั้งต้นแล้ว");
        router.refresh();
        loadVersions();
      } else {
        if (res.status === 401) markLoggedOut();
        setError(res.error);
        setStatus("");
      }
    } catch {
      // aborted
    }
  }

  const activeIsBaseline =
    source?.kind === "static" || versions?.find((v) => v.active)?.kind === "baseline";
  const canCommit = phase === "previewed" && preview?.canCommit === true && files.length > 0;

  return (
    <div className="space-y-5 text-sm">
      {/* 1. Choose files */}
      <section aria-labelledby={`${inputId}-files`} className="space-y-3">
        <h3 id={`${inputId}-files`} className={sectionTitleClass}>
          <Upload aria-hidden="true" className={iconCls} />
          เลือกไฟล์ที่ต้องการนำเข้า
        </h3>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={IMPORT_ACCEPT}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          aria-describedby={`${inputId}-hint`}
          className={`flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed p-5 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${disabledClass} ${
            dragging
              ? "border-brand-600 bg-brand-50 dark:bg-brand-900/40"
              : "border-zinc-300 hover:border-brand-400 hover:bg-brand-50/60 dark:border-zinc-700 dark:hover:bg-brand-900/20"
          }`}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-200">
            <Upload aria-hidden="true" className="h-5 w-5" />
          </span>
          <span className="font-semibold">คลิกเลือกไฟล์ หรือลากไฟล์มาวางที่นี่</span>
          <span id={`${inputId}-hint`} className={mutedClass}>
            เลือกพร้อมกันได้หลายไฟล์ (สูงสุด {MAX_IMPORT_FILES} ไฟล์ ไฟล์ละไม่เกิน{" "}
            {formatFileSize(MAX_IMPORT_FILE_BYTES)}) รองรับ .xlsx และ .csv
          </span>
        </button>

        {files.length > 0 && (
          <ul aria-label="ไฟล์ที่เลือก" className="space-y-1">
            {files.map((f) => (
              <li
                key={`${f.name}-${f.size}`}
                className="flex items-center gap-2 rounded-lg border border-zinc-200 px-2 py-1.5 dark:border-zinc-800"
              >
                <FileSpreadsheet aria-hidden="true" className={`${iconCls} text-brand-700 dark:text-brand-300`} />
                <span className="min-w-0 flex-1 truncate" title={f.name}>
                  {f.name}
                </span>
                <span className={`${mutedClass} shrink-0 tabular-nums`}>{formatFileSize(f.size)}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => resetPreview(files.filter((x) => x !== f))}
                  aria-label={`นำไฟล์ ${f.name} ออก`}
                  title="นำออก"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:hover:bg-zinc-800 ${disabledClass}`}
                >
                  <X aria-hidden="true" className={iconCls} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {fileErrors.length > 0 && (
          <ul role="alert" className="space-y-0.5 text-xs text-red-700 dark:text-red-300">
            {fileErrors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}

        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs leading-5 dark:border-zinc-800 dark:bg-zinc-800/40">
          <p className="font-semibold">รูปแบบไฟล์ที่ระบบตรวจสอบและอัปเดตอัตโนมัติ:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>
              <strong>ไฟล์ติดตาม KPI ยุทธศาสตร์:</strong> หนึ่งชีตต่อหนึ่งปีงบประมาณ ชื่อชีตต้องระบุปี เช่น{" "}
              <CodeChip>ผลงาน ปี 2570</CodeChip> (ไฟล์ CSV ให้ระบุปีในชื่อไฟล์) มีคอลัมน์ Q1–Q4, สรุปผล,
              ผู้รับผิดชอบ{" "}
              <em>
                (รองรับคอลัมน์เสริม <CodeChip>รหัส HA</CodeChip> หรือ <CodeChip>เชื่อมโยง HA</CodeChip>{" "}
                ต่อท้าย เพื่อจับคู่ตัวชี้วัด HA อัตโนมัติ)
              </em>
            </li>
            <li>
              <strong>ไฟล์มาตรฐาน HA:</strong> ไฟล์ Excel ที่มีชีต <CodeChip>HA-Part 1</CodeChip> ถึง{" "}
              <CodeChip>HA-Part 4</CodeChip> หรือไฟล์ CSV รายหมวด หัวตารางระบุปีของแต่ละคอลัมน์ เช่น{" "}
              <CodeChip>ปี 2566</CodeChip> … <CodeChip>ปี 2570</CodeChip>
            </li>
            <li>
              นำเข้าปีใหม่ (เช่น 2570) ระบบจะเพิ่มปีนั้น ส่วนการนำเข้าปีเดิมซ้ำจะ<strong>แทนที่ข้อมูลของปีนั้น</strong>{" "}
              (ใช้แก้ไขข้อมูลที่ผิด) โดยปีอื่นและส่วนที่ไม่มีในไฟล์ยังคงใช้ข้อมูลเดิม ไฟล์ .xls แบบเก่าให้บันทึกเป็น .xlsx
              ก่อน
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={busy || files.length === 0}
            onClick={() => void runPreview()}
            className={`${primaryButtonClass} ${disabledClass}`}
          >
            {phase === "previewing" ? (
              <Loader2 aria-hidden="true" className={`${iconCls} animate-spin`} />
            ) : (
              <SearchCheck aria-hidden="true" className={iconCls} />
            )}
            ตรวจสอบไฟล์
          </button>
        </div>
      </section>

      {/* Status (announced) + errors */}
      <p role="status" aria-live="polite" className={status ? "rounded-lg bg-brand-50 p-2 text-sm font-medium text-brand-900 dark:bg-brand-900/30 dark:text-brand-100" : "sr-only"}>
        {phase === "done" && status && (
          <CheckCircle2 aria-hidden="true" className={`${iconCls} mr-1 inline text-emerald-600`} />
        )}
        {status}
      </p>
      {error && (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          <XCircle aria-hidden="true" className={`${iconCls} mt-0.5`} />
          {error}
        </p>
      )}

      {/* 2. Preview */}
      {preview && (
        <PreviewSection
          preview={preview}
          canCommit={canCommit}
          committing={phase === "committing"}
          confirm={confirmCommit}
          onAskConfirm={() => setConfirmCommit(true)}
          onCancelConfirm={() => setConfirmCommit(false)}
          onCommit={() => void runCommit()}
        />
      )}

      {/* 3. History */}
      <section aria-labelledby={`${inputId}-history`} className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <h3 id={`${inputId}-history`} className={sectionTitleClass}>
          <History aria-hidden="true" className={iconCls} />
          ประวัติการนำเข้า
        </h3>
        {versionsLoading && !versions ? (
          <p className={`${mutedClass} flex items-center gap-1.5`}>
            <Loader2 aria-hidden="true" className={`${iconCls} animate-spin`} />
            กำลังโหลดประวัติ…
          </p>
        ) : versionsError ? (
          <p className="text-xs text-red-700 dark:text-red-300">{versionsError}</p>
        ) : (
          <>
            <p className={mutedClass}>
              {source?.kind === "import"
                ? `ขณะนี้แดชบอร์ดใช้ข้อมูลชุดที่ ${source.versionId ?? "-"} (นำเข้าเมื่อ ${formatThaiDateTime(source.createdAt)}${source.createdBy ? ` โดย ${source.createdBy}` : ""})`
                : "ขณะนี้แดชบอร์ดใช้ข้อมูลตั้งต้น (ไฟล์ต้นฉบับที่ตรวจสอบแล้ว)"}
              {versions && versions.length > 0 && " — เลือก “ใช้ข้อมูลชุดนี้” เพื่อย้อนกลับไปใช้ข้อมูลชุดก่อนหน้า"}
            </p>
            {versions && versions.length > 0 && !activeIsBaseline && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {confirmBaseline ? (
                  <>
                    <span className="min-w-0 flex-1 text-xs font-medium text-amber-800 dark:text-amber-200">
                      ยืนยันคืนค่าข้อมูลตั้งต้น? ทุกคนที่เปิดแดชบอร์ดจะเห็นข้อมูลตั้งต้น (ไฟล์ต้นฉบับที่ตรวจสอบแล้ว)
                      และยังย้อนกลับไปใช้ข้อมูลชุดอื่นได้จากประวัติการนำเข้า
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runRestoreBaseline()}
                      className={`${primaryButtonClass} ${disabledClass}`}
                    >
                      {restoringBaseline ? (
                        <Loader2 aria-hidden="true" className={`${iconCls} animate-spin`} />
                      ) : (
                        <RotateCcw aria-hidden="true" className={iconCls} />
                      )}
                      ยืนยัน
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmBaseline(false)}
                      className={`${buttonClass} ${disabledClass}`}
                    >
                      ยกเลิก
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmBaseline(true)}
                    className={`${buttonClass} ${disabledClass}`}
                  >
                    <RotateCcw aria-hidden="true" className={iconCls} />
                    คืนค่าข้อมูลตั้งต้น
                  </button>
                )}
              </div>
            )}
            {versions && versions.length === 0 ? (
              <p className={mutedClass}>ยังไม่มีการนำเข้าข้อมูล</p>
            ) : (
              <ul className="space-y-2">
                {versions?.map((v) => (
                  <li
                    key={v.id}
                    className={`rounded-lg border p-2 ${
                      v.active
                        ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30"
                        : "border-zinc-200 dark:border-zinc-800"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <CodeChip>ชุดที่ {v.id}</CodeChip>
                      <Pill>{versionKindLabel(v)}</Pill>
                      {v.active && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                          ใช้งานอยู่
                        </span>
                      )}
                      <span className={`${mutedClass} ml-auto`}>
                        {formatThaiDateTime(v.createdAt)} โดย {v.createdBy || "ไม่ระบุ"}
                      </span>
                    </div>
                    {v.note && <p className="mt-1 text-xs">{v.note}</p>}
                    {v.files.length > 0 ? (
                      <ul aria-label={`ไฟล์ต้นฉบับของชุดที่ ${v.id}`} className="mt-1 space-y-0.5">
                        {v.files.map((f) => (
                          <li key={f.id} className="flex items-center gap-1.5 text-xs">
                            <Download aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-300" />
                            <a
                              href={`/api/kpi/strategy/files/${f.id}`}
                              download
                              title={`ดาวน์โหลด ${f.name}`}
                              className="min-w-0 break-all text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-300"
                            >
                              {f.name}
                            </a>
                            <span className={`${mutedClass} shrink-0 tabular-nums`}>({formatFileSize(f.size)})</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      v.fileNames.length > 0 && (
                        <p className={`mt-0.5 ${mutedClass} break-all`}>
                          ไฟล์: {v.fileNames.join(", ")} (ไม่ได้เก็บไฟล์ต้นฉบับ)
                        </p>
                      )
                    )}
                    {!v.active && (
                      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                        {confirmRestoreId === v.id ? (
                          <>
                            <span className="text-xs font-medium text-amber-800 dark:text-amber-200">
                              ยืนยันใช้ข้อมูลชุดที่ {v.id}? ทุกคนที่เปิดแดชบอร์ดจะเห็นข้อมูลชุดนี้แทน
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runRestore(v.id)}
                              className={`${primaryButtonClass} ${disabledClass}`}
                            >
                              {restoringId === v.id ? (
                                <Loader2 aria-hidden="true" className={`${iconCls} animate-spin`} />
                              ) : (
                                <RotateCcw aria-hidden="true" className={iconCls} />
                              )}
                              ยืนยัน
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmRestoreId(null)}
                              className={`${buttonClass} ${disabledClass}`}
                            >
                              ยกเลิก
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmRestoreId(v.id)}
                            className={`${buttonClass} ${disabledClass}`}
                          >
                            <RotateCcw aria-hidden="true" className={iconCls} />
                            ใช้ข้อมูลชุดนี้
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function PreviewSection({
  preview,
  canCommit,
  committing,
  confirm,
  onAskConfirm,
  onCancelConfirm,
  onCommit,
}: {
  preview: ImportPreview;
  canCommit: boolean;
  committing: boolean;
  confirm: boolean;
  onAskConfirm: () => void;
  onCancelConfirm: () => void;
  onCommit: () => void;
}) {
  const headingId = useId();
  const errors = preview.issues.filter((i) => i.level === "error");
  const warnings = preview.issues.filter((i) => i.level === "warning");

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h3 id={headingId} className={sectionTitleClass}>
        <SearchCheck aria-hidden="true" className={iconCls} />
        ผลการตรวจสอบไฟล์
      </h3>

      {preview.blocks.length === 0 ? (
        <p className={mutedClass}>ไม่พบข้อมูลที่ตรงกับรูปแบบที่รองรับในไฟล์ที่เลือก</p>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4">
          <table className={`${tableClass} min-w-[36rem]`}>
            <caption className="sr-only">ส่วนข้อมูลที่จะถูกแทนที่ เทียบจำนวนเดิมกับข้อมูลใหม่</caption>
            <thead className={theadClass}>
              <tr>
                <th scope="col" className={thClass}>ส่วนข้อมูล</th>
                <th scope="col" className={thRightClass}>เดิม → ใหม่ (รายการ)</th>
                <th scope="col" className={thRightClass}>ค่าเปลี่ยน</th>
                <th scope="col" className={thRightClass}>เพิ่ม</th>
                <th scope="col" className={thRightClass}>หายไป</th>
              </tr>
            </thead>
            <tbody>
              {preview.blocks.map((b) => (
                <tr key={`${b.block}-${b.year ?? b.partIdx ?? ""}`} className="border-b border-zinc-100 align-top dark:border-zinc-800">
                  <td className={tdClass}>
                    <p className="font-semibold">{b.label}</p>
                    {b.examples.length > 0 && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-300">
                          ดูตัวอย่างการเปลี่ยนแปลง ({b.examples.length})
                        </summary>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-zinc-700 dark:text-zinc-300">
                          {b.examples.map((ex, i) => (
                            <li key={i}>{ex}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </td>
                  <td className={`${tdRightClass} whitespace-nowrap`}>
                    {b.oldCount} → <strong>{b.newCount}</strong>
                  </td>
                  <td className={tdRightClass}>{b.changed}</td>
                  <td className={tdRightClass}>{b.added}</td>
                  <td className={tdRightClass}>{b.removed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {preview.issues.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold">
            พบปัญหา {errors.length > 0 && <span className="text-red-700 dark:text-red-300">ข้อผิดพลาด {errors.length} รายการ</span>}
            {errors.length > 0 && warnings.length > 0 && " • "}
            {warnings.length > 0 && <span className="text-amber-700 dark:text-amber-300">คำเตือน {warnings.length} รายการ</span>}
          </p>
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {[...errors, ...warnings].map((i, n) => (
              <li
                key={n}
                className={`flex items-start gap-1.5 rounded-lg border p-2 text-xs ${
                  i.level === "error"
                    ? "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100"
                    : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
                }`}
              >
                {i.level === "error" ? (
                  <XCircle aria-hidden="true" className={`${iconCls} mt-0.5`} />
                ) : (
                  <AlertTriangle aria-hidden="true" className={`${iconCls} mt-0.5`} />
                )}
                <span>
                  <span className="sr-only">{i.level === "error" ? "ข้อผิดพลาด: " : "คำเตือน: "}</span>
                  <span className="font-semibold">{issueLocation(i)}</span> — {i.message}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview.skippedSheets.length > 0 && (
        <div className="text-xs">
          <p className="font-semibold">ชีตที่ข้าม (ไม่ตรงกับรูปแบบที่รองรับ) {preview.skippedSheets.length} ชีต:</p>
          <p className={`${mutedClass} break-words`}>
            {preview.skippedSheets.map((s) => `${s.fileName} › ${s.sheetName}`).join(", ")}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
        {confirm ? (
          <>
            <p className="min-w-0 flex-1 text-xs font-medium text-amber-800 dark:text-amber-200">
              ยืนยันบันทึกข้อมูล? เมื่อบันทึกแล้วทุกคนที่เปิดแดชบอร์ดจะเห็นข้อมูลชุดใหม่ทันที
              (ย้อนกลับได้จากประวัติการนำเข้า)
            </p>
            <button
              type="button"
              disabled={!canCommit || committing}
              onClick={onCommit}
              className={`${primaryButtonClass} ${disabledClass}`}
            >
              {committing ? (
                <Loader2 aria-hidden="true" className={`${iconCls} animate-spin`} />
              ) : (
                <Save aria-hidden="true" className={iconCls} />
              )}
              ยืนยันบันทึก
            </button>
            <button
              type="button"
              disabled={committing}
              onClick={onCancelConfirm}
              className={`${buttonClass} ${disabledClass}`}
            >
              ยกเลิก
            </button>
          </>
        ) : (
          <>
            {!preview.canCommit && (
              <p className="min-w-0 flex-1 text-xs text-red-700 dark:text-red-300">
                ยังบันทึกไม่ได้: ไม่พบข้อมูลที่ใช้ได้ หรือมีข้อผิดพลาดที่ต้องแก้ไขในไฟล์ก่อน
              </p>
            )}
            <button
              type="button"
              disabled={!canCommit}
              onClick={onAskConfirm}
              className={`${primaryButtonClass} ${disabledClass}`}
            >
              <Save aria-hidden="true" className={iconCls} />
              บันทึกข้อมูล
            </button>
          </>
        )}
      </div>
    </section>
  );
}
