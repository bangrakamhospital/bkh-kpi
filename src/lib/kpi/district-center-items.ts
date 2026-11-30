/**
 * Pages of the district data center, numbered as in the inspection
 * checklist. Client-safe (constants only); used by the index page and the
 * sub-navigation.
 */

export interface CenterPage {
  /** Checklist number. */
  no: number;
  href: `/district/center/${string}`;
  /** Short label for the navigation. */
  label: string;
  /** Title exactly as written in the checklist. */
  title: string;
  description: string;
}

export const CENTER_HOME = "/district/center";

export const CENTER_PAGES: readonly CenterPage[] = [
  {
    no: 4,
    href: "/district/center/ppfs",
    label: "PPFS",
    title: "Dashboard ติดตามผลการดำเนินงาน PPFS ระดับอำเภอ",
    description: "เป้าหมาย ผลงาน และเงินตามอัตรา สปสช. รายหน่วยบริการ ตำบล และหมู่",
  },
  {
    no: 5,
    href: "/district/center/pp-workload",
    label: "PP workload",
    title: "Dashboard ติดตามผลการดำเนินงาน PP workload ระดับอำเภอ",
    description: "ปริมาณงานบริการ P&P Basic Services เทียบเป้าหมาย รายหน่วยบริการ ตำบล และหมู่",
  },
  {
    no: 6,
    href: "/district/center/vaccine",
    label: "วัคซีนเด็ก 0–5 ปี",
    title: "Dashboard ความครอบคลุมการได้รับวัคซีนเด็ก 0–5 ปี",
    description: "ความครอบคลุมรายวัคซีนตามกลุ่มอายุ รายหน่วยบริการ ตำบล และหมู่",
  },
  {
    no: 7,
    href: "/district/center/ncd",
    label: "คัดกรองโรคเรื้อรัง",
    title: "Dashboard คัดกรองโรคเรื้อรังในกลุ่มเป้าหมาย",
    description: "คัดกรองเบาหวาน/ความดันโลหิตสูงอายุ 35 ปีขึ้นไป และการตรวจยืนยันกลุ่มสงสัยป่วย",
  },
  {
    no: 8,
    href: "/district/center/child-development",
    label: "พัฒนาการเด็ก",
    title: "Dashboard คัดกรองพัฒนาการเด็ก",
    description: "DSPM อายุ 9, 18, 30, 42 และ 60 เดือน: คัดกรอง สงสัยล่าช้า ติดตาม และสมวัย",
  },
  {
    no: 9,
    href: "/district/center/elderly",
    label: "คัดกรองผู้สูงอายุ",
    title: "Dashboard คัดกรองผู้สูงอายุ",
    description: "ADL หกล้ม ความจำ ซึมเศร้า และด้านอื่นของผู้สูงอายุ 60 ปีขึ้นไป พร้อมผลที่พบ",
  },
  {
    no: 10,
    href: "/district/center/map",
    label: "แผนที่กลุ่มเปราะบาง",
    title: "Dashboard แผนที่กลุ่มเปราะบางในพื้นที่",
    description: "จำนวนผู้สูงอายุติดบ้าน ติดเตียง และผู้พิการ แสดงบนแผนที่รายตำบล",
  },
];

/** Page by href; throws on an unknown href (programming error). */
export function centerPage(href: CenterPage["href"]): CenterPage {
  const page = CENTER_PAGES.find((p) => p.href === href);
  if (!page) throw new Error(`unknown center page ${href}`);
  return page;
}
