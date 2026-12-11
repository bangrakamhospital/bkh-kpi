# ผู้รับบริการ (Service overview) — definitions

Tab "ผู้รับบริการ" at `/`. Source: **HOSxP only** (bkhosxp, MariaDB 10.11).
Data layer: `src/lib/kpi/overview.ts` (`getServiceOverview`), SQL:
`src/lib/kpi/sql/overview-hosxp.ts`, range logic (client-safe):
`src/lib/kpi/overview-range.ts`, contract: `src/lib/kpi/overview-types.ts`.
Verified with db-cli on 2026-11-12. Aggregates only — no hn/name/cid is
returned.

## Date range

| preset | from .. to (Asia/Bangkok, inclusive) |
|---|---|
| `today` (default) | today .. today |
| `yesterday` | today-1 .. today-1 |
| `7d` | today-6 .. today |
| `month` | 1st of this month .. today |
| `fiscal` | 1 Oct of the current Thai fiscal year .. today |
| `custom` | `from`/`to` ISO; invalid -> today; swapped if from > to; clamped to [2015-01-01, today]; max 366 days (keeps `to`) |

**Previous period** (`prevFrom..prevTo`) = the same number of days
immediately before `from` (today -> yesterday; month 1–12 Nov -> 20–31 Oct;
fiscal 1 Oct–12 Nov -> 19 Aug–30 Sep). It is NOT "same period last year".

All date predicates are `col BETWEEN :from AND :to` on indexed date columns
(EXPLAIN: range scans on `ovst.ix_vstdate_curdep`, `er_regist.ix_vstdate`,
`ipt.regdate`).

## Cards

| metric | definition | tables |
|---|---|---|
| ผู้รับบริการ (คน) `patients` | `COUNT(DISTINCT hn)` of OPD visits in range (a person with several visits in a multi-day range counts once) | `ovst.vstdate` |
| OPD (ครั้ง) `opdVisits` | `COUNT(*)` of visits in range. Includes ER/PCU visits and visits that led to an admission (`ovst.an` not null). Cancelled visits need no filter: HOSxP moves them from `ovst` to `ovst_cancel` (0 overlap in FY2570) | `ovst` |
| ER (ครั้ง) `er` | `er_regist` rows with `vstdate` in range whose `vn` still exists in `ovst` (all ER registrations, not only urgent triage levels) | `er_regist`, `ovst` |
| Admit ใหม่ `admitNew` | `ipt.regdate` in range, all wards **including home ward** | `ipt` |
| ผู้ป่วยในขณะนี้ `inpatientNow` | current admissions `ipt.dchdate IS NULL`, joined to `ward` (drops 10 stale 2024 rows with `ward` NULL), **excluding home ward**. Not range-dependent | `ipt`, `ward` |
| เตียง `bedTotal` | sum of `ward.bedcount` over active wards + inactive wards that still have patients (SQL `wards`), excluding home ward. `bedcount` = `real_bedcount` at this site | `ward` |
| Home ward `homeWardNow` | current admissions in the home ward | `ipt`, `ward` |

Occupancy % (UI) = `inpatientNow / bedTotal`.

**Home ward**: HOSxP here has no home-ward flag (searched
`information_schema` for `%home%ward%` / `is_home%` columns — none). It is
identified by ward name `Home ward` (ward code `17`, spclty 09, 20 beds on
paper); `isHomeWard()` matches the name (`/home\s*ward|โฮมวอร์ด/i`) or
code in `HOME_WARD_CODES = ["17"]`. Home ward is removed from `wards`.

**ตึกแม่และเด็ก (newborns rooming-in)**: a newborn born here shares the
mother's bed, so it does not occupy a bed; only a sick baby that is admitted
does. HOSxP rule (`IS_NEWBORN` in `sql/overview-hosxp.ts`, as the user
specified): **`ipt.ipt_admit_type_id = 4`** (`ipt_admit_type` 4 = แรกเกิด).
The field is filled since 2019; before that it is NULL, so a NULL type falls
back to "has an `ipt_newborn` row" (AN created at birth, `mother_an` = the
mother's AN in ward 04 LR). A sick baby admitted later is type 1 (ทั่วไป)
and is counted. FY2569 check (ward 03): 125 type-4 births age 0-1 d (all
with `ipt_newborn`); 20 type-1 readmissions age 3-16 d. In 2025, 5 ward-03
stays have an `ipt_newborn` row but type ≠ 4; by the rule they are counted.
In **every** ward newborn admissions are kept out of
`patients`/`patientDays` and reported as
`newbornsRoomingIn`/`newbornDaysRoomingIn`. So they are excluded from
`inpatientNow`, ward occupancy and the donut. The UI shows them as
"+ ทารกแรกเกิดอยู่กับแม่ n คน (ไม่คิดเตียง)". (Until 2026-12-11 this applied
to ward 03 only; FY2569 had one type-4 baby in ward 02 with the mother in
the same ward, which was counted then.) Check 2026-12-11 (FY2569, all
wards): 137 type-4 admissions, all age 0-1 d with `ipt_newborn`; the
baby's AN is in ward 03 on a ward-03 `bedno` while the mother's AN stays
in ward 04 (LR) — 134 of 136 with a mother AN. 24 type-1 babies age 3-26 d.

**Same figures as bkh-wait (port 84).** bkh-wait's bed board applies the
same newborn rule and the same 180-day cutoff (`wards` query), reads
HOSxP every 5 min (cron `*/5`), and shows "ข้อมูล ณ". The overview of a
range that includes today is cached per 5-minute clock slot
(`LIVE_SLOT_MS` in overview.ts, `cacheLife` stale 60 / revalidate 300 /
expire 900) and the ward box shows "ข้อมูล ณ HH:MM น." (`asOf`). The two
can still differ by an admission or discharge that happens between the
two reads within the same slot.
Limitation: a baby born here who becomes sick while still on the birth AN
is not detectable and stays uncounted.

## Ward box `wards` (follows the date range)

The card `inpatientNow` is a right-now snapshot; the ward box
(`WardDonut`) follows `from..to` (SQL `wardStays`):

- stays overlapping the range: `regdate <= :to AND (dchdate IS NULL OR dchdate >= :from)`.
- **patient-days** (วันนอน) = midnight census: day d counts when
  `seg_start <= d < seg_end`, clipped to the range. Still admitted → end
  `:to + 1` (`:to` is never after today). Same-day admit/discharge = 1 day.
- **ward segments** follow `iptbedmove` ward changes (`oward <> nward`):
  regdate → first move in the first move's `oward` (or `ipt.ward` if no
  move), then each `nward` until the next move / end. FY2569: 502 ward
  changes, 459 on the admit day (registration corrections), 43 later.
- `patients` = distinct AN with ≥ 1 day in the ward (a transferred patient
  counts in each ward, so the sum can exceed real patients).
- occupancy % = `patientDays × 100 / (beds × days)`, days = inclusive day
  count of the range. Donut shares = patient-days; centre = average daily
  census (`Σ patientDays / days`). Home ward excluded.
- Check (2026-11-17): range = today gives exactly the snapshot counts per
  ward (01:26, 02:32, 04:3, 18:1, 19:6, 03: 0 + newborn 1). FY2569 range
  query ~0.5 s.

## Charts

- **hourly**: visits in range by `HOUR(ovst.vsttime)`, 24 entries 0..23 (zeros filled).
- **departments**: visits by `ovst.main_dep`, label from
  `kskdepartment.department`, which at this site already starts with
  `NNN-` (e.g. `062-จุดซักประวัติโรคไม่ติดต่อเรื้อรัง`); otherwise the label
  is `code-name`. Disabled departments show as `ปิดใช้งาน-NNN-...`. Sorted by
  visits desc, all departments (UI groups top 15 + อื่นๆ).
- **pttypes**: visits by the visit's right `ovst.pttype -> pttype.hipdata_code`
  (NHSO main fund), grouped (`PTTYPE_GROUPS` in overview.ts):

  | code | label | hipdata_code |
  |---|---|---|
  | UC | สิทธิ UC | UCS |
  | OFC | สิทธิข้าราชการ | OFC |
  | SSS | สิทธิประกันสังคม | SSS, SSI |
  | LGO | สิทธิ อปท | LGO |
  | CSH | ชำระเงิน | CSH |
  | INS | พ.ร.บ.ผู้ประสบภัยจากรถ | INS |
  | NR | สิทธิต่างด้าว | NRD, NRH |
  | GOV | สิทธิเบิกหน่วยงานอื่น | BKK, BMT, SRT, PTY, PVT, STP, A2 |
  | OTHER | อื่นๆ/ไม่ระบุ | anything else / empty |

  Alternatives checked: `pttype.pcode` (18 card types, e.g. ผู้สูงอายุ/อสม. —
  too fine and not "fund"), `pttype_eclaim_id` (15 claim types). hipdata_code
  is closest to the reference screenshot (~8 groups).
  Performance: ovst is aggregated by pttype in a derived table first;
  a direct `ovst JOIN pttype` made the optimizer scan via `ovst.ix_pttype`
  (~20 s for 6 weeks vs ~0.25 s).
- **ageSex**: distinct patients (hn) in range. Age = `vn_stat.age_y` of the
  patient's youngest visit in range (= age at first visit); sex =
  `vn_stat.sex` (1 male, 2 female; 100 % filled in FY2570). Bands 0-4, 5-14,
  15-24, 25-34, 35-44, 45-54, 55-64, 65-74, 75+. Totals equal `patients`.

## Verified figures (db-cli, 2026-11-12 ~09:15)

| | today 12 Nov | yesterday 11 Nov | FY2570 1 Oct–12 Nov |
|---|---|---|---|
| patients | 419 | 747 | 15,864 |
| opdVisits | 419 | 819 | 25,328 |
| er | 15 | 92 | 4,305 |
| admitNew | 7 | 20 | 1,013 |

Now: inpatient 64 (wards 01:24, 02:22, 19:7, 03:3, 04:3, 16:3, 18:2) /
180 beds = 35.6 %, home ward 68 — matches the reference screenshot exactly.
Today's ageSex sums to 419; FY ageSex sums to 15,864 (= patients). Today's
pttypes: UC 347, OFC 28, SSS 25, LGO 8, CSH 8, INS 2, GOV 1 (7 groups).
The screenshot's 400 / ER 8 were taken earlier in the day (visits still
arriving; 8 of today's 15 ER registrations were before 08:00).

## 10 อันดับกลุ่มโรค (`diseaseGroups`)

Component: `src/components/kpi/overview/DiseaseGroupTop.tsx` (two cards,
OPD | IPD, side by side on `lg`, stacked on mobile). SQL:
`OVERVIEW_SQL.diseaseGroupsOpd` / `diseaseGroupsIpd`. Uses the page range
(`from..to`); no previous-period comparison.

**Grouping = MOPH standard groups as configured in HOSxP** (checked with
db-cli 2026-11-12):

- OPD: **รง.504, 21 groups** — `rpt_504_name` (21 rows, Thai `name1`) +
  `rpt_504_code` (36 ICD-10 ranges `code1..code2`).
- IPD: **รง.505, 75 groups** — `rpt_505_name` (75 rows) + `rpt_505_code`
  (112 ranges).
- No range overlaps (0 `icd101` codes match >1 group in either table).
- `vn_stat.gr504` / `an_stat.gr504` exist but are never filled here (all
  NULL), so the mapping is done in SQL: `code BETWEEN code1 AND code2`.
- `rpt_505_name` fixes applied in TS (`NAME_505_FIXES`): group 14 (CA
  Cervix) carries group 13's Thai name ("เต้านม") → "เนื้องอกร้ายที่ปากมดลูก";
  group 17 typo → "ความผิดปกติของต่อมไทรอยด์".

| | OPD | IPD |
|---|---|---|
| unit | visit (`ovst.vn`), ครั้ง | discharged admission (`ipt.an`), ครั้ง |
| date basis | `ovst.vstdate` in range (same universe as `opdVisits`) | **`ipt.dchdate` in range** — รง.505 is a discharge report and the diagnosis is final only at discharge. Differs from the `admitNew` card (regdate). All wards incl. home ward (same as `admitNew`) |
| diagnosis | principal dx `vn_stat.pdx` (= `ovstdiag` diagtype `1`; identical for 100 % of Oct 2026 visits) | principal dx `an_stat.pdx` (= `iptdiag` diagtype `1`; identical for 100 % of Oct 2026 discharges) |
| injuries | pdx S/T → classified by the external cause `MIN(ovstdiag.icd10)` with diagtype `5` (groups 19–21 are V01–Y89) | same with `iptdiag` diagtype `5` (groups 68–75) |

Counted per visit / per admission (not distinct persons). One group per
visit (principal dx only — secondary diagnoses are not counted).

### IPD card: two views (`diseaseGroupsIpdAdmit` / `diseaseGroupsIpd`)

The IPD card "10 อันดับกลุ่มโรค ผู้ป่วยใน" (`IpdDiseaseGroupCard.tsx`) has a
toggle with two views. Both use the same รง.505 grouping tables
(`rpt_505_code` / `rpt_505_name`), the same S/T → external-cause rule and the
same ranking/% rules; they differ in date basis and diagnosis source. The
IPD column of the table above describes the **discharge** view only.

| | "รับใหม่ (แรกรับ)" (default) — `diseaseGroupsIpdAdmit` | "จำหน่าย (รง.505)" — `diseaseGroupsIpd` |
|---|---|---|
| unit | new admission (`ipt`), ครั้ง | discharged admission (`ipt.an`), ครั้ง |
| date basis | **`ipt.regdate` in range** — same universe and same total as the "Admit ใหม่" card (`admitNew`), all wards incl. home ward | **`ipt.dchdate` in range** (see table above) |
| diagnosis | admitting diagnosis = principal dx of the OPD visit that sent the patient in: `ovstdiag` diagtype `1` of `ipt.vn` | final `an_stat.pdx` (= `iptdiag` diagtype `1`) |
| injuries | pdx S/T → external cause `MIN(ovstdiag.icd10)` diagtype `5` of the same `vn` | `iptdiag` diagtype `5` |
| availability | immediate (no coding wait) | coding lags ~1–3 days after discharge, so the most recent days show `รอลงรหัสวินิจฉัย N ครั้ง` (`uncoded`) |
| status | **provisional** | final |

"รับใหม่ (แรกรับ)" details:

- `ipt.vn` NULL, or the admitting visit has no diagtype `1` row (only
  diagtype `2`, or not yet diagnosed) → counted as `uncoded` (`no_dx`).
- Source is `ovstdiag`, not `vn_stat.pdx`: over regdate 2025-11-12..2026-11-12
  (10,256 admissions) the two disagreed on only 2 rows (one `vn_stat` not yet
  refreshed, one `ovstdiag` row deleted). `ovstdiag` is the source of truth
  and the fresher one, which is the purpose of this view. No `vn` has more
  than one diagtype `1` row.
- **Accuracy is limited — treat as provisional.** Compared with the final
  `an_stat.pdx` on 906 coded discharges (1 Oct–12 Nov 2026), the admitting
  dx matched: exact code ~41 %, same 3-character code ~53 %, same ICD-10
  chapter ~71 %. The UI should label this view as แรกรับ/เบื้องต้น and not
  use it as the official รง.505 figure; use "จำหน่าย (รง.505)" for that.
- Performance: `ipt.regdate` range scan + dependent subqueries on
  `ovstdiag.vn`; ~8 ms / day, ~35 ms / month, ~0.35 s / 366 days.
- Verified (db-cli): 12 Nov 2026 (1 day) 46 admissions = `admitNew` —
  36 classified + 2 unclassified + 8 uncoded; 13 Oct–12 Nov 2026: 762
  admissions (22 unclassified, 9 uncoded).

**Not classified** (excluded from the ranking and from the % denominator,
shown as a note under each card):

- `unclassified`: a principal dx that fits no range — **Z codes** (factors
  influencing health status: check-ups, vaccination, NCD follow-up
  Z00–Z99; ~42 % of OPD visits), U codes, injuries without an external
  cause. IPD (HOSxP's 505 table) additionally has no range for malignant
  neoplasms other than liver/lung/breast/cervix and K64–K67. Excluding Z
  is standard: neither 504 nor 505 has a Z group.
- `uncoded`: principal dx still empty (OPD visits in progress today;
  discharges not yet coded — 101 of the 1–12 Nov 2026 discharges).

ร้อยละ (UI) = group count / `classified` (sum of all groups), not / all
visits. Badge = `classified`.

Performance (EXPLAIN, Oct 2026): `ovst` range on `ix_vstdate_curdep` +
`vn_stat` eq_ref; external-cause lookup is a dependent subquery on
`ovstdiag.vn`, evaluated for S/T rows only. OPD ~0.3 s / month,
~3.4 s / 366 days (a derived `ovstdiag`-by-`vstdate` table was ~10×
slower). IPD: `ipt` range on `dchdate` + `an_stat` eq_ref, ~40 ms / month.

Verified figures (db-cli 2026-11-12), Oct 2026 (1–31):

- OPD 18,409 visits = 10,562 classified + 7,847 unclassified (Z 7,820,
  U 27) + 0 uncoded. Top: 9 โรคระบบไหลเวียนเลือด 1,906; 4 ต่อมไร้ท่อฯ 1,756;
  11 ระบบย่อยอาหาร 1,384; 13 กล้ามเนื้อฯ 1,056; 18 อาการ/อาการแสดง 671.
- IPD 704 discharges = 687 classified + 17 unclassified (Z 12, other
  cancers 5). Top: 21 ความผิดปกติจากสารออกฤทธิ์ (F10–F19) 98; 67 อาการ
  (R00–R99) 84; 22 จิตเภท (F20–F29) 47. 139 of the 704 are home ward
  (121 F-codes), which drives the F groups.
