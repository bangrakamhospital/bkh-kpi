import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { AdminAccessCodesClient } from "@/components/admin/AdminAccessCodesClient";
import { PageViewAudit } from "@/components/audit/PageViewAudit";
import { HeaderAuth } from "@/components/auth/HeaderAuth";

export const metadata: Metadata = {
  title: "ลิงก์ผู้ตรวจภายนอก | โรงพยาบาลบางระกำ KPI",
  robots: { index: false, follow: false },
};

export default function AdminAccessCodesPage() {
  return (
    <>
      <header className="bg-linear-to-r from-brand-700 via-brand-800 to-brand-900 pb-12 pt-5 text-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 sm:flex-nowrap sm:px-6">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white p-1">
            <Image src="/logo.png" alt="โลโก้โรงพยาบาล" width={32} height={32} className="h-8 w-8 object-contain" />
          </span>
          <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
            <p className="text-base font-bold tracking-wide text-brand-100">
              โรงพยาบาลบางระกำ KPI
            </p>
            <h1 className="mt-0.5 text-sm font-semibold leading-5">
              ลิงก์เข้าสู่ระบบสำหรับผู้ตรวจภายนอก
            </h1>
            <Link
              href="/"
              className="mt-1 inline-flex items-center gap-1 text-xs text-brand-100 hover:text-white hover:underline"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              กลับแดชบอร์ด
            </Link>
          </div>
          <HeaderAuth />
        </div>
      </header>
      <main className="mx-auto -mt-8 w-full max-w-6xl flex-1 px-4 pb-8 sm:px-6">
        <PageViewAudit path="/admin/access-codes" />
        <AdminTabs active="access-codes" />
        <AdminAccessCodesClient />
      </main>
    </>
  );
}
