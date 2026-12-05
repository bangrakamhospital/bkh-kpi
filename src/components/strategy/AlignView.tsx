"use client";

import { useMemo } from "react";
import { CheckCircle2 } from "lucide-react";
import type { StrategyDashboardData } from "@/lib/kpi/strategy-types";
import { kpiYearPair } from "@/lib/kpi/strategy-format";
import { Card, Pill, RichText } from "@/components/strategy/ui";
import { alignInsights, dataQualityAudit } from "./strategy-insights";

/**
 * "เชื่อมโยงยุทธศาสตร์ & HA": alignment cards (explicit links from the
 * optional "รหัส HA" column + six keyword-matched domains) and the
 * automatic data-quality audit. All text is computed from `data`
 * (strategy-insights.ts).
 */
export function AlignView({ data }: { data: StrategyDashboardData }) {
  const { cards, explicitCount, unmatchedLinks } = useMemo(() => alignInsights(data), [data]);
  const audit = useMemo(() => dataQualityAudit(data, unmatchedLinks), [data, unmatchedLinks]);
  const latestYear = kpiYearPair(data).latest?.year;

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="การเชื่อมโยงเข็มมุ่งยุทธศาสตร์ รพ.บางระกำ กับผลลัพธ์มาตรฐาน HA (Data-Driven Synergy)"
        subtitle="เปรียบเทียบข้อมูลตรงจากทั้ง 2 ไฟล์ ในประเด็นยุทธศาสตร์หลัก เพื่อตรวจสอบความสอดคล้องและทิศทางการพัฒนา"
        action={
          <Pill>
            {explicitCount > 0
              ? `เชื่อมโยงจากคอลัมน์ HA (${explicitCount} ข้อ) + จับคู่อัตโนมัติ`
              : "โหมดจับคู่อัตโนมัติ (รองรับไฟล์เดิม & คอลัมน์รหัส HA)"}
          </Pill>
        }
      />

      {cards.length === 0 ? (
        <Card
          title="ยังไม่พบตัวชี้วัดที่จับคู่ได้"
          subtitle={
            latestYear
              ? `ไม่พบ KPI ปี ${latestYear} ที่ตรงกับประเด็นยุทธศาสตร์หลัก หรือคอลัมน์ รหัส HA ในข้อมูลชุดนี้`
              : "ยังไม่มีข้อมูล KPI ยุทธศาสตร์ในระบบ (ผู้ดูแลระบบนำเข้าไฟล์ผลงาน KPI ได้จากปุ่มนำเข้าไฟล์ด้านบน)"
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {cards.map((a) => (
            <Card key={a.key} title={a.title}>
              <div className="flex flex-col gap-2">
                <span className="w-fit rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-100">
                  {a.domain}
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg bg-zinc-50 p-2 dark:bg-zinc-800/50">
                    <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">{a.kpiLabel}</p>
                    <p className="text-xs">{a.kpiVal}</p>
                  </div>
                  <div className="rounded-lg bg-zinc-50 p-2 dark:bg-zinc-800/50">
                    <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">{a.haLabel}</p>
                    <p className="text-xs">{a.haVal}</p>
                  </div>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  <strong className="text-zinc-900 dark:text-zinc-100">สรุปผลวิเคราะห์:</strong>{" "}
                  {a.insight}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card
        title="ข้อค้นพบด้านคุณภาพข้อมูล (Data Quality & Governance Notes) เพื่อการขับเคลื่อนด้วยข้อมูล"
        subtitle={
          audit.length
            ? `จากการตรวจสอบความสอดคล้องของข้อมูลทั้ง 2 ไฟล์โดยอัตโนมัติ พบประเด็นธรรมาภิบาลข้อมูล ${audit.length} รายการ`
            : "ผลการตรวจสอบความสอดคล้องของข้อมูลทั้ง 2 ไฟล์โดยอัตโนมัติ: ไม่พบความคลาดเคลื่อนของโครงสร้างข้อมูล"
        }
      >
        {audit.length === 0 ? (
          <p className="flex items-center justify-center gap-1.5 py-4 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            ข้อมูลตารางสรุป เกณฑ์เป้าหมาย และการเชื่อมโยงสอดคล้องตรงกันครบถ้วน
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-zinc-100 dark:bg-zinc-800">
                <tr>
                  <th scope="col" className="px-2 py-2 font-medium">แหล่งข้อมูล</th>
                  <th scope="col" className="px-2 py-2 font-medium">ประเด็นที่ตรวจพบจากไฟล์ข้อมูลจริง</th>
                  <th scope="col" className="px-2 py-2 font-medium">
                    ข้อเสนอแนะเชิงระบบข้อมูล (Data Governance)
                  </th>
                </tr>
              </thead>
              <tbody>
                {audit.map((n) => (
                  <tr key={n.source} className="border-t border-zinc-200 align-top dark:border-zinc-800">
                    <td className="px-2 py-2 font-bold text-brand-700 dark:text-brand-100">{n.source}</td>
                    <td className="px-2 py-2">
                      <RichText segments={n.finding} />
                    </td>
                    <td className="px-2 py-2">
                      <RichText segments={n.recommendation} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
