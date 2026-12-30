/**
 * Departments of "Dashboard แผนก" (/dept), in card order. Pure module (no
 * server-only): read by the /dept card grid, the department pages and the
 * expense API (a department slug is valid only when listed here).
 *
 * `href` set = the department has a dashboard (active card); null = shown
 * as "ยังไม่มี Dashboard" without a link. To add a dashboard: build the
 * page under /dept/<slug>, then set `href`.
 */

export type DeptIcon =
  | "eye"
  | "siren"
  | "baby"
  | "heart"
  | "bed"
  | "id-card"
  | "flask"
  | "droplets";

export interface DeptDef {
  /** URL segment and the key of dept_expense.dept (^[a-z][a-z0-9-]{1,30}$). */
  slug: string;
  /** Card title (Thai). */
  label: string;
  /** One-line description (Thai). */
  description: string;
  icon: DeptIcon;
  /** Dashboard page, or null when the department has none yet. */
  href: string | null;
  /**
   * Dashboard that runs on bkh-wait (port 84) instead of this app: key of
   * WAIT_PATHS (src/components/kpi/wait-links.ts). The card links there;
   * keep `href` null so the department never holds expense lines here.
   */
  waitPage?: "lab";
  /**
   * erp.org_unit.code of the department: an ERP `unit_head` of that unit
   * may view and edit THIS department's manual expenses. The unit and the
   * grant are created by an admin at /erp/admin (never seeded).
   */
  orgUnitCode?: string;
  /** Default item of a new manual expense line (Thai). */
  defaultExpenseItem?: string;
}

export const DEPARTMENTS: readonly DeptDef[] = [
  {
    slug: "eye",
    label: "คลินิกตา",
    description: "ยอดตรวจรายวัน วินิจฉัย ผ่าตัดต้อเนื้อ / ต้อกระจก รายได้และรายจ่ายของคลินิก",
    icon: "eye",
    href: "/dept/eye",
    defaultExpenseItem: "ค่าจ้างจักษุแพทย์",
    orgUnitCode: "EYE",
  },
  {
    slug: "lab",
    label: "Lab",
    description: "ห้องปฏิบัติการ: จำนวนสั่งตรวจ ระยะเวลารอผล (TAT) รายได้ และคุณภาพ IQC / EQA",
    icon: "flask",
    href: null,
    waitPage: "lab",
  },
  {
    // Manual daily logs (no HOSxP); editors per section: src/lib/dept/env-types.ts
    slug: "env",
    label: "Env",
    description: "สิ่งแวดล้อม: คุณภาพน้ำประปา/น้ำทิ้ง ระบบบำบัดน้ำเสีย มาตรวัดน้ำ เครื่องสูบน้ำ ขยะมูลฝอย (บันทึกโดยเจ้าหน้าที่)",
    icon: "droplets",
    href: "/dept/env",
  },
  {
    slug: "er",
    label: "ห้องฉุกเฉิน (ER)",
    description: "งานอุบัติเหตุและฉุกเฉิน",
    icon: "siren",
    href: null,
  },
  {
    slug: "lr",
    label: "ห้องคลอด (LR)",
    description: "งานห้องคลอด",
    icon: "baby",
    href: null,
  },
  {
    slug: "anc",
    label: "คลินิกฝากครรภ์ (ANC)",
    description: "งานฝากครรภ์",
    icon: "heart",
    href: null,
  },
  {
    slug: "ipd",
    label: "ผู้ป่วยใน (IPD)",
    description: "งานหอผู้ป่วยใน",
    icon: "bed",
    href: null,
  },
  {
    slug: "registry",
    label: "ห้องบัตร",
    description: "งานเวชระเบียนและห้องบัตร",
    icon: "id-card",
    href: null,
  },
];

export const DEPT_HOME = "/dept";

export function findDept(slug: string): DeptDef | undefined {
  return DEPARTMENTS.find((d) => d.slug === slug);
}

/** Departments that have a dashboard (the only ones that may hold expense lines). */
export function findActiveDept(slug: string): DeptDef | undefined {
  const d = findDept(slug);
  return d?.href ? d : undefined;
}
