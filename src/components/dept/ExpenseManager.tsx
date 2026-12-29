"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Lock, Pencil, Plus, Receipt, Save, Trash2, X } from "lucide-react";
import {
  ErpClientError,
  erpFetch,
  fmtMoney,
  newIdempotencyKey,
  parseNumberInput,
  useErpGet,
} from "@/components/erp/erp-client";
import {
  btnDanger,
  btnOutline,
  btnPrimary,
  BusyIcon,
  cardCls,
  EmptyRow,
  ErrorCard,
  iconCls,
  InlineError,
  inputCls,
  labelCls,
  LoadingCard,
  SectionTitle,
  tableCls,
  tableWrapCls,
  tdCls,
  thCls,
  theadCls,
} from "@/components/erp/ui";
import { formatThaiMonthShort } from "@/components/kpi/format";
import { periodClass } from "@/components/kpi/overview/table-styles";
import {
  DEPT_EXPENSE_LIMITS,
  type DeptExpenseListResponse,
  type DeptExpenseRow,
} from "@/lib/dept/expense-types";
import { entryPeriodLabel, monthLabel } from "./period";

/** "YYYY-MM" of the month before. */
function previousMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

interface Draft {
  month: string;
  item: string;
  personName: string;
  amount: string;
  note: string;
}

const errorText = (err: unknown) =>
  err instanceof ErpClientError ? err.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่";

/**
 * Manual expense lines of a department (per person, per month). Lines are
 * loaded from /api/dept/expenses, which answers 403 unless the user has
 * permission for THIS department (admin / erp_admin / finance / director,
 * or the ERP unit_head of the department's org_unit); editing (`canEdit`)
 * excludes director. The server re-checks every call.
 * After a change the server totals of the page are refreshed.
 */
export function ExpenseManager({
  dept,
  fiscalYear,
  months,
  lastMonth,
  selectedMonth,
}: {
  dept: string;
  fiscalYear: number;
  /** Months of the fiscal year offered in the form ("YYYY-MM"). */
  months: string[];
  /**
   * Last month counted in the page totals (the period end: current month
   * for the running year). Later months are "advance" lines: listed,
   * marked, excluded from the total; never a copy target.
   */
  lastMonth: string;
  /** Month shown (null = the whole fiscal year). */
  selectedMonth: string | null;
}) {
  const router = useRouter();
  const url = `/api/dept/expenses?dept=${encodeURIComponent(dept)}&fy=${fiscalYear}`;
  const { data, loading, error, reload } = useErpGet<DeptExpenseListResponse>(url);

  const defaultMonth = selectedMonth ?? lastMonth;
  const emptyDraft = (item: string): Draft => ({ month: defaultMonth, item, personName: "", amount: "", note: "" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [createKey, setCreateKey] = useState<string>(() => newIdempotencyKey());
  const [editing, setEditing] = useState<{ row: DeptExpenseRow; draft: Draft } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (loading) return <LoadingCard label="กำลังโหลดรายจ่ายรายบุคคล..." />;
  if (error) {
    if (error.status === 403 || error.code === "auditor") {
      return (
        <div className={`${cardCls} flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-400`}>
          <Lock aria-hidden="true" className={`${iconCls} mt-0.5`} />
          <span>
            <span className="block font-medium text-zinc-800 dark:text-zinc-200">คุณไม่มีสิทธิ์ดูหรือกรอกรายจ่ายรายบุคคลของแผนกนี้</span>
            ผู้มีสิทธิ์: หัวหน้าหน่วยงานของแผนก (บทบาท ERP “หัวหน้าหน่วยงาน” ของหน่วยงานแผนกนี้) การเงิน ผู้ดูแล ERP (ดูและกรอกได้) และผู้บริหาร (ดูได้อย่างเดียว) ขอสิทธิ์ได้จากผู้ดูแล ERP
          </span>
        </div>
      );
    }
    return <ErrorCard error={error} onRetry={reload} />;
  }
  if (!data) return null;

  const rows = selectedMonth ? data.rows.filter((r) => r.month === selectedMonth) : data.rows;
  const isAdvance = (r: DeptExpenseRow) => r.month > lastMonth;
  const advanceCount = rows.filter(isAdvance).length;
  // same months as the expense card / monthly table: advance lines excluded
  const total = rows.reduce((s, r) => s + (isAdvance(r) ? 0 : r.amount), 0);
  // copy into the selected month, or the last counted month (never a future one)
  const copyTarget = selectedMonth ?? lastMonth;
  const copySource = copyTarget ? previousMonth(copyTarget) : "";

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setMessage(null);
    try {
      await fn();
      reload();
      router.refresh();
    } catch (err) {
      setMessage(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  const amountOf = (d: Draft): number | null => {
    const n = parseNumberInput(d.amount);
    return n === null || n < 0 ? null : n;
  };

  const submitCreate = (d: Draft) =>
    run("create", async () => {
      const amount = amountOf(d);
      if (amount === null) throw new ErpClientError(400, "กรุณากรอกจำนวนเงินเป็นตัวเลขไม่ติดลบ");
      await erpFetch(`/api/dept/expenses`, {
        method: "POST",
        body: {
          dept,
          month: d.month,
          item: d.item,
          personName: d.personName,
          amount,
          note: d.note,
          idempotencyKey: createKey,
        },
      });
      setCreateKey(newIdempotencyKey());
      setDraft(null);
    });

  const submitEdit = (row: DeptExpenseRow, d: Draft) =>
    run(`edit-${row.id}`, async () => {
      const amount = amountOf(d);
      if (amount === null) throw new ErpClientError(400, "กรุณากรอกจำนวนเงินเป็นตัวเลขไม่ติดลบ");
      await erpFetch(`/api/dept/expenses/${row.id}`, {
        method: "PATCH",
        body: { item: d.item, personName: d.personName, amount, note: d.note, version: row.version },
      });
      setEditing(null);
    });

  const remove = (row: DeptExpenseRow) => {
    if (!window.confirm(`ลบรายการ "${row.item}" เดือน ${formatThaiMonthShort(row.month)} ?`)) return;
    void run(`delete-${row.id}`, async () => {
      await erpFetch(`/api/dept/expenses/${row.id}`, { method: "DELETE", body: { version: row.version } });
    });
  };

  const copy = () =>
    run("copy", async () => {
      await erpFetch(`/api/dept/expenses/copy`, {
        method: "POST",
        body: { dept, fromMonth: copySource, toMonth: copyTarget },
      });
    });

  const fields = (d: Draft, set: (d: Draft) => void, withMonth: boolean) => (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      {withMonth && (
        <label className={labelCls}>
          <span>เดือน</span>
          <select className={inputCls} value={d.month} onChange={(e) => set({ ...d, month: e.target.value })}>
            {months.map((m) => (
              <option key={m} value={m}>
                {formatThaiMonthShort(m)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={labelCls}>
        <span>รายการ</span>
        <input
          className={inputCls}
          value={d.item}
          maxLength={DEPT_EXPENSE_LIMITS.item}
          required
          onChange={(e) => set({ ...d, item: e.target.value })}
        />
      </label>
      <label className={labelCls}>
        <span>ชื่อผู้รับเงิน (ถ้ามี)</span>
        <input
          className={inputCls}
          value={d.personName}
          maxLength={DEPT_EXPENSE_LIMITS.personName}
          onChange={(e) => set({ ...d, personName: e.target.value })}
        />
      </label>
      <label className={labelCls}>
        <span>จำนวนเงิน (บาท)</span>
        <input
          className={`${inputCls} text-right tabular-nums`}
          inputMode="decimal"
          value={d.amount}
          required
          onChange={(e) => set({ ...d, amount: e.target.value })}
        />
      </label>
      <label className={labelCls}>
        <span>หมายเหตุ</span>
        <input
          className={inputCls}
          value={d.note}
          maxLength={DEPT_EXPENSE_LIMITS.note}
          onChange={(e) => set({ ...d, note: e.target.value })}
        />
      </label>
    </div>
  );

  const colSpan = data.canEdit ? 7 : 6;

  return (
    <section aria-label="รายจ่ายรายบุคคล" className={`${cardCls} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <SectionTitle icon={Receipt}>รายจ่ายที่กรอก</SectionTitle>
          <p className={periodClass}>{entryPeriodLabel(fiscalYear, selectedMonth, lastMonth)}</p>
        </div>
        {data.canEdit && (
          <div className="flex flex-wrap gap-2">
            {copyTarget && (
              <button
                type="button"
                className={btnOutline}
                disabled={busy !== null}
                onClick={() => void copy()}
                title="ค่าจ้างเหมารายเดือนซ้ำทุกเดือน: คัดลอกทุกรายการของเดือนก่อนมาเดือนนี้ (เฉพาะเดือนที่ยังไม่มีรายการ)"
              >
                <BusyIcon busy={busy === "copy"} icon={Copy} />
                คัดลอกจาก {monthLabel(copySource)} มา {monthLabel(copyTarget)}
              </button>
            )}
            <button
              type="button"
              className={btnPrimary}
              disabled={busy !== null || draft !== null}
              onClick={() => setDraft(emptyDraft(data.defaultItem))}
            >
              <Plus aria-hidden="true" className={iconCls} />
              เพิ่มรายการ
            </button>
          </div>
        )}
      </div>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">
        ข้อมูลนี้ (ชื่อและค่าจ้างรายบุคคล) แสดงเฉพาะผู้มีสิทธิ์ ทุกการเพิ่ม/แก้ไข/ลบถูกบันทึกในประวัติการใช้งาน
        {data.canEdit ? "" : " คุณมีสิทธิ์ดูอย่างเดียว ไม่สามารถเพิ่ม/แก้ไขได้"}
      </p>
      <InlineError message={message} />

      {draft && (
        <form
          className="space-y-2 rounded-lg border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-800 dark:bg-brand-900/20"
          onSubmit={(e) => {
            e.preventDefault();
            void submitCreate(draft);
          }}
        >
          {fields(draft, setDraft, true)}
          <div className="flex gap-2">
            <button type="submit" className={btnPrimary} disabled={busy !== null}>
              <BusyIcon busy={busy === "create"} icon={Save} />
              บันทึก
            </button>
            <button type="button" className={btnOutline} disabled={busy !== null} onClick={() => setDraft(null)}>
              <X aria-hidden="true" className={iconCls} />
              ยกเลิก
            </button>
          </div>
        </form>
      )}

      <div className={tableWrapCls}>
        <table className={tableCls}>
          <thead className={theadCls}>
            <tr>
              <th scope="col" className={thCls}>เดือน</th>
              <th scope="col" className={thCls}>รายการ</th>
              <th scope="col" className={thCls}>ชื่อผู้รับเงิน</th>
              <th scope="col" className={`${thCls} text-right`}>จำนวนเงิน (บาท)</th>
              <th scope="col" className={thCls}>หมายเหตุ</th>
              <th scope="col" className={thCls}>ผู้บันทึกล่าสุด</th>
              {data.canEdit && <th scope="col" className={thCls}><span className="sr-only">จัดการ</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {rows.length === 0 && <EmptyRow colSpan={colSpan}>ยังไม่มีรายการ</EmptyRow>}
            {rows.map((r) =>
              editing?.row.id === r.id ? (
                <tr key={r.id}>
                  <td className={tdCls} colSpan={colSpan}>
                    <form
                      className="space-y-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submitEdit(r, editing.draft);
                      }}
                    >
                      <p className="font-medium">แก้ไขรายการเดือน {formatThaiMonthShort(r.month)}</p>
                      {fields(editing.draft, (d) => setEditing({ row: r, draft: d }), false)}
                      <div className="flex gap-2">
                        <button type="submit" className={btnPrimary} disabled={busy !== null}>
                          <BusyIcon busy={busy === `edit-${r.id}`} icon={Save} />
                          บันทึก
                        </button>
                        <button type="button" className={btnOutline} disabled={busy !== null} onClick={() => setEditing(null)}>
                          <X aria-hidden="true" className={iconCls} />
                          ยกเลิก
                        </button>
                      </div>
                    </form>
                  </td>
                </tr>
              ) : (
                <tr key={r.id} className={isAdvance(r) ? "text-zinc-500 dark:text-zinc-400" : undefined}>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    {formatThaiMonthShort(r.month)}
                    {isAdvance(r) && (
                      <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                        ล่วงหน้า
                      </span>
                    )}
                  </td>
                  <td className={tdCls}>{r.item}</td>
                  <td className={tdCls}>{r.personName || "-"}</td>
                  <td className={`${tdCls} text-right tabular-nums`}>{fmtMoney(r.amount)}</td>
                  <td className={`${tdCls} whitespace-pre-line`}>{r.note || "-"}</td>
                  <td className={tdCls}>{r.enteredByName || "-"}</td>
                  {data.canEdit && (
                    <td className={`${tdCls} whitespace-nowrap`}>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className={btnOutline}
                          disabled={busy !== null}
                          aria-label={`แก้ไข ${r.item}`}
                          onClick={() =>
                            setEditing({
                              row: r,
                              draft: {
                                month: r.month,
                                item: r.item,
                                personName: r.personName,
                                amount: String(r.amount),
                                note: r.note,
                              },
                            })
                          }
                        >
                          <Pencil aria-hidden="true" className={iconCls} />
                        </button>
                        <button
                          type="button"
                          className={btnDanger}
                          disabled={busy !== null}
                          aria-label={`ลบ ${r.item}`}
                          onClick={() => remove(r)}
                        >
                          <BusyIcon busy={busy === `delete-${r.id}`} icon={Trash2} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-zinc-300 bg-zinc-50 font-semibold dark:border-zinc-700 dark:bg-zinc-900">
                <td className={tdCls} colSpan={3}>รวม{advanceCount > 0 ? " (ไม่รวมรายการล่วงหน้า)" : ""}</td>
                <td className={`${tdCls} text-right tabular-nums`}>{fmtMoney(total)}</td>
                <td className={tdCls} colSpan={colSpan - 4} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {advanceCount > 0 && (
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          รายการเดือนล่วงหน้า {advanceCount} รายการ (หลัง {monthLabel(lastMonth)}) แสดงไว้เพื่อแก้ไขได้ แต่ไม่รวมในยอดรวม
          รายจ่าย และสุทธิของหน้านี้ จนกว่าจะถึงเดือนนั้น
        </p>
      )}
    </section>
  );
}
