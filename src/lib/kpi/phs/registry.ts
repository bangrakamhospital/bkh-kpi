/**
 * The 46 district-level KPIs of the Phitsanulok provincial KPI system
 * (PHS-KPI, kpi.plkhealth.go.th, fiscal year 2569) shown on /hospital,
 * and what the hospital can compute from HOSxP for each of them.
 * Pure data, safe for server and client.
 *
 * PHS_FALLBACK_KPIS = the provincial definitions as published for FY2569
 * (public data, no person fields). Used only when no synced snapshot
 * exists yet; a stored snapshot always wins.
 * PHS_FEASIBILITY = group A/B/C, comparability and the hospital
 * definition. Definitions and verification: docs/kpi/phs-kpi-hospital.md.
 */
import type {
  PhsComparability,
  PhsGroup,
  PhsPopulation,
  ProvinceKpiMeta,
} from "./types";

export const PHS_FALLBACK_FISCAL_YEAR = 2569;

/* prettier-ignore */
export const PHS_FALLBACK_KPIS: readonly ProvinceKpiMeta[] = [
  {"id":"KPI02","name":"ร้อยละของเด็ก อายุ 0 - 5 ปี มีพัฒนาการสมวัย","criteria":"ร้อยละ 88","condition":">=","target":88,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานส่งเสริมสุขภาพ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ","ตัวชี้วัดตามคำรับรองการปฏิบัติราชการ"]},
  {"id":"KPI03","name":"ร้อยละของเด็กปฐมวัยที่มีพัฒนาการล่าช้าเข้าถึงบริการพัฒนาการและสุขภาพจิตที่ได้มาตรฐาน","criteria":"ร้อยละ 30","condition":">=","target":30,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานส่งเสริมสุขภาพ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI04","name":"ร้อยละของเด็ก อายุ 0 – 5 ปี ฟันดีไม่มีผุ (Cavity Free)","criteria":"ร้อยละ 80","condition":">=","target":80,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานทันตสาธารณสุข","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI05","name":"ร้อยละของชุมชนมีการดำเนินการจัดการสุขภาพที่เหมาะสมกับประชาชน","criteria":"ร้อยละ 90 (คิดจากตำบลเป้าหมาย)","condition":">=","target":89.97,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI06","name":"อัตราความรอบรู้ด้านสุขภาพของประชาชนไทย อายุ 15 ปี ขึ้นไป","criteria":"ร้อยละ 92.93 *** เชิงปริมาณ","condition":">=","target":92.93,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานส่งเสริมสุขภาพ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI07.1","name":"ร้อยละการตรวจติดตามยืนยันวินิจฉัยกลุ่มสงสัยป่วย โรคเบาหวาน","criteria":"ร้อยละ 70","condition":">=","target":70,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI07.2","name":"ร้อยละการตรวจติดตามยืนยันวินิจฉัยกลุ่มสงสัยป่วย โรคความดันโลหิตสูง","criteria":"ร้อยละ 80","condition":">=","target":80,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI07.3","name":"ร้อยละผู้ป่วยโรคเบาหวานที่ควบคุมระดับน้ำตาลได้ดี","criteria":"ร้อยละ 40","condition":">=","target":40,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI07.4","name":"ร้อยละผู้ป่วยโรคความดันโลหิตสูงที่ควบคุมความดันโลหิตได้ดี","criteria":"ร้อยละ 60","condition":">=","target":60,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI07.5","name":"ร้อยละของผู้ป่วยเบาหวานชนิดที่ 2 ที่เข้าสู่โรคเบาหวานระยะสงบ (DM remission)","criteria":"ร้อยละ 10","condition":">=","target":10,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI08","name":"อัตราการเสียชีวิตและบาดเจ็บจากอุบัติเหตุทางถนนในกลุ่มเด็กและเยาวชนลดลง (ช่วงวัย 1 - 18 ปี) ลดลงอย่างน้อยร้อยละ 3","criteria":"เกณฑ์เป้าหมาย ลดลงอย่างน้อย ร้อยละ 3 สูตรคำนวณ ((A-B)/B) x 100 A = (จำนวนผู้เสียชีวิตรวมกับจำนวนผู้บาดเจ็บปี 2569) – (จำนวนผู้เสียชีวิตรวมกับจำนวนผู้บาดเจ็บค่าเฉลี่ย 3 ปี 2566 - 2568) B = จำนวนผู้เสียชีวิตรวมกับจำนวนผู้บาดเจ็บค่าเฉลี่ย ปี 2566 - 2568","condition":"<=","target":3,"formula":"(A-B)/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI09","name":"ร้อยละความครอบคลุมของวัคซีนป้องกันหัด-คางทูม-หัดเยอรมัน เข็มที่ 2 (MMR2) ในเด็กอายุต่ำกว่า 3 ปี ระดับจังหวัด เป็นไปตามเป้าหมายการกำจัดโรคหัดตามพันธสัญญานานาชาติ","criteria":"ร้อยละ 95","condition":">=","target":95,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคติดต่อ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI10.1","name":"ร้อยละของโรงพยาบาลที่พัฒนาอนามัยสิ่งแวดล้อมได้ตามเกณฑ์ GREEN & CLEAN Hospital Challenge ระดับมาตรฐานขึ้นไป (รพช. 8 แห่ง)","criteria":"ร้อยละ 95","condition":">=","target":95,"formula":"A/B*100","excellence":"PP&P","areaLevel":"อำเภอ","department":"กลุ่มงานอนามัยสิ่งแวดล้อมและอาชีวอนามัย","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI11","name":"ร้อยละผู้ป่วยไตเรื้อรัง stage 5 รายใหม่ ลดลงจากปีงบประมาณก่อนหน้า","criteria":"ลดลง มากกว่าหรือเท่ากับ ร้อยละ 5","condition":">=","target":5,"formula":"(B-A)/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI12","name":"อัตราตายผู้ป่วยติดเชื้อในกระแสเลือดแบบรุนแรงชนิด community-acquired","criteria":"น้อยกว่าร้อยละ 24","condition":"<","target":24,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI13.1","name":"อัตราความสำเร็จการรักษาผู้ป่วยวัณโรคปอดรายใหม่","criteria":"ร้อยละ 88","condition":">=","target":88,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคติดต่อ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI14","name":"อัตราตายของผู้ป่วยโรคหลอดเลือดสมอง (Stroke: 160-164)","criteria":"น้อยกว่า ร้อยละ 7","condition":"<","target":7,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI15.1","name":"อัตราตายของผู้ป่วยโรคกล้ามเนื้อหัวใจตายเฉียบพลันชนิด STEMI","criteria":"น้อยกว่าร้อยละ 9","condition":"<","target":9,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI16","name":"อัตราตายทารกแรกเกิดอายุน้อยกว่าหรือเท่ากับ 28 วัน","criteria":"น้อยกว่า 3.6 ต่อทารกเกิดมีชีพ 1000 คน","condition":"<","target":3.6,"formula":"A/B*1000","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานส่งเสริมสุขภาพ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI17","name":"ร้อยละความครอบคลุมการคัดกรองการได้ยินของทารกแรกเกิด","criteria":"มากกว่า ร้อยละ 95","condition":">=","target":95,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานส่งเสริมสุขภาพ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI18.4","name":"ร้อยละของผู้ป่วย Palliative Care ได้รับบริการดูแลต่อเนื่องที่บ้าน/ชุมชน (มิติที่ 3)","criteria":"ร้อยละ 55","condition":">=","target":55,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI18.5","name":"ร้อยละของผู้ป่วย palliative care ที่ได้รับการทำ family meeting และ Advance Care Planning (มิติที่ 4)","criteria":"ร้อยละ 85","condition":">=","target":85,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI18.7","name":"ร้อยละของผู้ป่วยประคับประคอง (Palliative Care) ที่ได้รับการดูแลตามแผนดูแลล่วงหน้า (ACP) อย่างมีคุณภาพ โดยมีสถานที่เสียชีวิตเป็นไปตามความประสงค์ (Preferred Place of Death) (มิติที่ 4)","criteria":"ร้อยละ 60","condition":">=","target":60,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI18.8","name":"ร้อยละของผู้ป่วยกลุ่มโรคมะเร็งระยะประคับประคอง ICD-10 รหัส C00-C96 หรือ D37-D48 ที่ได้รับการจัดการอาการปวด และ/หรือ อาการรบกวน โดยใช้ Opioid (ติดตามผลการดำเนินการจาก HDC Workload) (มิติที่ 5)","criteria":"ร้อยละ 55","condition":">=","target":55,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI18.9","name":"ร้อยละของโรงพยาบาลที่ให้บริการ Home ward for active dying patient (มิติที่ 6)","criteria":"ร้อยละ 80","condition":">=","target":80,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI21","name":"หน่วยบริการปฐมภูมิและเครือข่ายหน่วยบริการปฐมภูมิที่ผ่านเกณฑ์คุณภาพมาตรฐานตาม พ.ร.บ. ระบบสุขภาพปฐมภูมิ พ.ศ. 2562","criteria":"ร้อยละ 80","condition":">=","target":80,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ","ตัวชี้วัดตามคำรับรองการปฏิบัติราชการ"]},
  {"id":"KPI22","name":"อัตราการฆ่าตัวตายสำเร็จ","criteria":"น้อยกว่า 7.8 ต่อแสนประชากร","condition":"<","target":7.8,"formula":"A/B*100000","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI22.1","name":"ร้อยละของผู้เสียชีวิตจากการฆ่าตัวตายที่ลดลงเมื่อเทียบกับปีงบประมาณที่ผ่านมา","criteria":"เป้าหมาย ลดลงร้อยละ 10 สูตรคำนวณ ((B-A)/B)x100 A = จำนวนผู้ผู้ฆ่าตัวตายสำเร็จปีปัจจุบัน B = จำนวนผู้ฆ่าตัวตายสำเร็จทั้งหมดที่มีอายุ 10 ปี ขึ้นไป ทั้งหมดในพื้นที่ ตั้งแต่วันที่ 1 ตุลาคม 2568 - 30 กันยายน 2569","condition":">=","target":10,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI22.2","name":"ร้อยละของผู้พยายามฆ่าตัวตายเข้าถึงบริการที่มีประสิทธิภาพ","criteria":"ร้อยละ 70","condition":">=","target":70,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI23","name":"ร้อยละของผู้ป่วยยาเสพติดเข้าสู่กระบวนการบำบัดรักษา ได้รับการดูแลอย่างมีคุณภาพต่อเนื่องจนถึงการติดตาม (เฉพาะระบบสมัครใจ) (Retention Rate)","criteria":"ร้อยละ 75","condition":">=","target":75,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานส่งเสริมสุขภาพ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ","ตัวชี้วัดตามคำรับรองการปฏิบัติราชการ"]},
  {"id":"KPI25","name":"ร้อยละของหน่วยงานที่ผ่านเกณฑ์มาตรฐานความมั่นคงปลอดภัยไซเบอร์ระดับสูง","criteria":"ร้อยละ 100 ของหน่วยงานผ่านเกณฑ์ฯ ระดับสูง","condition":">=","target":100,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานสุขภาพดิจิทัล","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI26.1","name":"ร้อยละของผู้ป่วยโรคเบาหวาน ได้รับการตรวจ HbA1c ซ้ําภายใน 90 วัน","criteria":"ไม่เกินร้อยละ 5","condition":"<=","target":5,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI26.2","name":"ร้อยละของผู้ป่วยโรคเบาหวาน ได้รับการตรวจ LDL-Cholesterol ซ้ําภายใน 90 วัน ไม่เกินร้อยละ 5","criteria":"ไม่เกินร้อยละ 5","condition":"<=","target":5,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI26.3","name":"ร้อยละของผู้ป่วยโรคเบาหวาน ได้รับการตรวจ HbA1c อย่างน้อยปีละ 1ครั้ง","criteria":"มากกว่าร้อยละ 70","condition":">=","target":70,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI26.4","name":"ร้อยละของผู้ป่วยโรคเบาหวาน ได้รับการตรวจ LDL-Cholesterol อย่างน้อยปีละ 1 ครั้ง","criteria":"มากกว่าร้อยละ 70","condition":">=","target":70,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI26.5","name":"ร้อยละของผู้ป่วยโรคเบาหวาน ได้รับการตรวจ Creatinine อย่างน้อยปีละ 1 ครั้ง","criteria":"มากกว่าร้อยละ 70","condition":">=","target":70,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI26.6","name":"ร้อยละของผู้มารับบริการ ได้รับการตรวจ Total Cholesterol ซ้ําภายใน 90 วัน","criteria":"ไม่เกินร้อยละ 5","condition":"<=","target":5,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI26.7","name":"ร้อยละของผู้มารับบริการ ได้รับการตรวจ Triglycerides ซ้ําภายใน 90 วัน","criteria":"ไม่เกินร้อยละ 5","condition":"<=","target":5,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI27.1","name":"คะแนนการประเมินประสิทธิภาพของหน่วยบริการ Total Performance Score (TPS) (รพศ. รพท. รพช.)","criteria":"คะแนนเต็ม 15 คะแนน ผ่านเกณฑ์ ต้องได้คะแนน 10.5 คะแนน ขึ้นไป (มากกว่า/เท่ากับ ร้อยละ 70) A = ดีมาก ( ≥ 12 คะแนน) B = ดี ( ≥ 10.5 คะแนน แต่ < 12 คะแนน) ไม่ผ่านเกณฑ์ C = พอใช้ ( ≥ 9 คะแนน แต่ < 10.5 คะแนน) D = ปรับปรุง ( ≥ 7.5 คะแนน แต่ < 9 คะแนน) F = ไม่ผ่าน ( < 7.5 คะแนน)","condition":">=","target":70,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานประกันสุขภาพ","types":["ตัวชี้วัดจังหวัด","ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI30","name":"มูลค่าการใช้ยาสมุนไพรในสิทธิ UC","criteria":"ร้อยละ 80","condition":">=","target":80,"formula":"A/B*100","excellence":"HRE","areaLevel":"อำเภอ","department":"กลุ่มงานการแพทย์แผนไทยและสมุนไพร","types":["ตัวชี้วัดตรวจราชการ"]},
  {"id":"KPI31","name":"ร้อยละของประชาชนที่มารับบริการในระดับปฐมภูมิได้รับการรักษาด้วยการแพทย์แผนไทยและการแพทย์ทางเลือก\"","criteria":"ร้อยละ 50","condition":">=","target":50,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานการแพทย์แผนไทยและสมุนไพร","types":["ตัวชี้วัดจังหวัด"]},
  {"id":"KPI32","name":"ร้อยละของผู้ป่วยจิตเวชยาเสพติดก่อความรุนแรง (SMI-V) ในเขตสุขภาพเข้าถึงบริการได้รับการดูแลต่อเนื่องและไม่ก่อความรุนแรงซ้ำ","criteria":"ร้อยละ 40","condition":">=","target":40,"formula":"A/B*100","excellence":"SE","areaLevel":"อำเภอ","department":"กลุ่มงานควบคุมโรคไม่ติดต่อสุขภาพจิตและยาเสพติด","types":["ตัวชี้วัดจังหวัด"]},
  {"id":"KPI35","name":"ร้อยละของหน่วยงานในสังกัดกระทรวงสาธารณสุขผ่านเกณฑ์การประเมิน ITA","criteria":"ร้อยละ 94 คิดจาก จำนวนหน่วยงานสังกัด สสจ.พิษณุโลก (รพ.9 แห่ง, สสอ.9 แห่ง, สสจ. 1 แห่ง) รวม 19 แห่ง","condition":">=","target":94,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มกฎหมาย","types":["ตัวชี้วัดจังหวัด"]},
  {"id":"KPI36","name":"ร้อยละของส่วนราชการสังกัดกระทรวงสาธารณสุขผ่านเกณฑ์การตรวจสอบและประเมินผลระบบการควบคุมภายใน และหน่วยงานในสังกัดสำนักงานปลัดกระทรวงสาธารณสุขได้รับการเสริมสร้างศักยภาพการป้องกันการทุจริตเชิงรุก","criteria":"ร้อยละ 85 คิดจาก จำนวนหน่วยงานสังกัด สสจ.พิษณุโลก (รพ.9 แห่ง, สสอ.9 แห่ง, สสจ. 1 แห่ง) รวม 19 แห่ง","condition":">=","target":85,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานบริหารทั่วไป","types":["ตัวชี้วัดจังหวัด"]},
  {"id":"KPI37.2","name":"ร้อยละของโรงพยาบาลชุมชน (ไม่รวม รพ. F3 ไม่มีเตียง) สังกัดสำนักงานปลัดกระทรวงสาธารณสุข มีคุณภาพผ่านการรับรองตามมาตรฐาน","criteria":"ร้อยละ 92","condition":">=","target":92,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดจังหวัด"]},
  {"id":"KPI38","name":"ร้อยละของการให้บริการการแพทย์ทางไกล (Telemedicine) ในโรงพยาบาลส่งเสริมสุขภาพตำบล (รพ.สต.)","criteria":"ร้อยละ 100 (เป็นเป้าหมายจากร้อยละ 30 ของจังหวัด นำมากระจายเป้าให้ทุกอำเภอ)","condition":">=","target":100,"formula":"A/B*100","excellence":"GE","areaLevel":"อำเภอ","department":"กลุ่มงานพัฒนาคุณภาพและรูปแบบบริการ","types":["ตัวชี้วัดตามคำรับรองการปฏิบัติราชการ"]},
];

/** Source of a hospital result computed in phase 1. */
export type PhsHospitalKey =
  | "DMC"
  | "HTC"
  | "CKD5"
  | "STEMI"
  | "RLU_HBA1C"
  | "RLU_LDL"
  | "RLU_CR"
  | "STROKE"
  | "NEONATAL"
  | "REPEAT_HBA1C"
  | "REPEAT_LDL"
  | "REPEAT_CHOL"
  | "REPEAT_TG";

export interface PhsFeasibility {
  group: PhsGroup;
  comparability: PhsComparability;
  population: PhsPopulation | null;
  /** Set for the KPIs that have a hospital result in this phase. */
  hospitalKey?: PhsHospitalKey;
  /**
   * Count of deaths (A) per month is small-cell suppressed in the popup
   * (1-4 hidden); the yearly total is shown, as the province does.
   */
  suppressMonthly?: boolean;
  /** Hospital definition shown in the popup (or why there is none). */
  definition: string;
  /** Short caveat shown next to the comparability label (/district only). */
  caveat?: string;
}

const NOT_HIS = "ไม่ใช่ข้อมูลใน HIS (ประเมิน/เอกสาร/ระบบอื่น) แสดงผลที่จังหวัดรายงาน";
const LATER = "คำนวณจาก HOSxP ได้บางส่วน/ต้องอนุมาน ยังไม่คำนวณในระยะนี้ แสดงผลที่จังหวัดรายงาน";

const c = (definition: string = NOT_HIS): PhsFeasibility => ({
  group: "C",
  comparability: "none",
  population: null,
  definition,
});
const b = (detail: string): PhsFeasibility => ({
  group: "B",
  comparability: "none",
  population: null,
  definition: `${LATER} (${detail})`,
});

/** Group A (computable) but planned for a later phase: no hospital figure yet. */
const aLater = (detail: string): PhsFeasibility => ({
  group: "A",
  comparability: "none",
  population: null,
  definition: `คำนวณจาก HOSxP ได้ อยู่ในแผนระยะถัดไป แสดงผลที่จังหวัดรายงาน (${detail})`,
});

const DM_REGISTRY =
  "ทะเบียนคลินิกเบาหวาน (clinicmember 001) สถานะยังรักษาอยู่ ยังมีชีวิต ลงทะเบียนก่อนวันตัดข้อมูล";
const HT_REGISTRY =
  "ทะเบียนคลินิกความดันโลหิตสูง (clinicmember 002) สถานะยังรักษาอยู่ ยังมีชีวิต ลงทะเบียนก่อนวันตัดข้อมูล";
const REPEAT_RULE =
  "นับเป็นคน: มีวันตรวจ 2 ครั้งติดกันห่างกันน้อยกว่า 90 วัน ทั้งสองครั้งอยู่ในปีงบ (นิยามเดียวกับแท็บอำเภอ) รายเดือน A = เดือนของการตรวจซ้ำครั้งแรก B = เดือนที่ตรวจครั้งแรก";

/** Feasibility of every district-level KPI (docs/kpi/phs-kpi-hospital.md). */
export const PHS_FEASIBILITY: Readonly<Record<string, PhsFeasibility>> = {
  KPI02: aLater("ผลพัฒนาการสมวัยของเด็กในเขต ต.บางระกำ จากรหัส DSPM"),
  KPI03: b("การเข้าถึงบริการกระตุ้นพัฒนาการบันทึกในระบบของกรมอนามัย"),
  KPI04: b("ผลสำรวจฟันผุเด็กเป็นรอบปี"),
  KPI05: c(),
  KPI06: c(),
  "KPI07.1": {
    group: "A",
    comparability: "part",
    population: "catchment",
    hospitalKey: "DMC",
    definition:
      "ประชากรเขตรับผิดชอบ รพ. (ต.บางระกำ) เท่านั้น ไม่ใช่ทั้งอำเภอ | B = คนไทยอายุ 35 ปีขึ้นไป ยังไม่ป่วย ที่คัดกรองแล้วสงสัยเบาหวาน (FBS ≥ 126) ตั้งแต่ 1 ต.ค. ถึง 30 มิ.ย. | A = ใน B ที่ได้ตรวจ FBS ทางห้องปฏิบัติการหลังวันคัดกรอง ภายในปีงบ (นิยามเดียวกับหน้าคัดกรอง)",
  },
  "KPI07.2": {
    group: "A",
    comparability: "part",
    population: "catchment",
    hospitalKey: "HTC",
    definition:
      "ประชากรเขตรับผิดชอบ รพ. (ต.บางระกำ) เท่านั้น ไม่ใช่ทั้งอำเภอ | B = คนไทยอายุ 35 ปีขึ้นไป ยังไม่ป่วย ที่คัดกรองแล้วสงสัยความดันโลหิตสูง (140–179/90–109) ตั้งแต่ 1 ต.ค. ถึง 30 มิ.ย. | A = ใน B ที่วัดความดันที่สถานบริการ (OBPM) หลังวันคัดกรอง ภายในปีงบ HOSxP ไม่มีข้อมูลวัดที่บ้าน (HBPM) จึงอาจต่ำกว่า HDC",
  },
  "KPI07.3": aLater("HbA1c ครั้งล่าสุด < 7 ในทะเบียนเบาหวาน รอยืนยันนิยามของจังหวัด"),
  "KPI07.4": aLater("ความดันครั้งล่าสุด < 140/90 ในทะเบียนความดัน รอยืนยันนิยามของจังหวัด"),
  "KPI07.5": b("ต้องอนุมานการหยุดยาเบาหวานจากรายการจ่ายยา"),
  KPI08: b("จังหวัดใช้ข้อมูลเฝ้าระวังการบาดเจ็บ นิยามต่างจากรหัสวินิจฉัย"),
  KPI09: aLater("ความครอบคลุม MMR2 ของเด็กในเขต ต.บางระกำ"),
  "KPI10.1": c(),
  KPI11: {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "CKD5",
    definition:
      "ผู้รับบริการของ รพ. | A = ผู้ป่วยไตเรื้อรังระยะ 5 รายใหม่ของปีงบนี้ (eGFR < 15 ตามกฎความเรื้อรังของ KPI Template ข้อ 20 ไม่นับ AKI) | B = รายใหม่ของปีงบก่อนทั้งปี | อัตรา = (B − A) / B × 100 (นิยามเดียวกับหน้าคัดกรอง) จังหวัดใช้ HDC ของทั้งอำเภอ ตัวเลขจึงต่างได้",
  },
  KPI12: b("แยก community-acquired กับ hospital-acquired ต้องดูเวชระเบียน"),
  "KPI13.1": c("ผลการรักษาวัณโรคอยู่ในระบบ NTIP แสดงผลที่จังหวัดรายงาน"),
  KPI14: {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "STROKE",
    suppressMonthly: true,
    definition:
      "ผู้ป่วยในของ รพ. | B = จำนวนครั้งที่จำหน่ายผู้ป่วยใน (ตามวันจำหน่าย) ที่มีการวินิจฉัยหลัก I60–I64 | A = ใน B ที่จำหน่ายแบบเสียชีวิต (สถานะ/ประเภทการจำหน่าย 08, 09) ส่งต่อไม่นับเป็นเสียชีวิต",
  },
  "KPI15.1": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "STEMI",
    suppressMonthly: true,
    definition:
      "ผู้รับบริการของ รพ. | B = จำนวนครั้งการเจ็บป่วย STEMI (I21.0–I21.3 ที่ ER/รับไว้/ส่งต่อ ครั้งที่ห่างกันไม่เกิน 28 วันนับเป็นครั้งเดียว) | A = เสียชีวิตที่ รพ. ภายใน 28 วัน (นิยามเดียวกับหน้าคัดกรอง) การเสียชีวิตหลังส่งต่อไม่อยู่ใน HOSxP",
  },
  KPI16: {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "NEONATAL",
    suppressMonthly: true,
    definition:
      "ทารกเกิดที่ รพ. | B = ทารกเกิดมีชีพที่บันทึกในทะเบียนทารกแรกเกิด (ตามวันเกิด) | A = ใน B ที่เสียชีวิตภายใน 28 วัน (จำหน่ายเสียชีวิตภายใน 28 วัน หรือวันเสียชีวิตในทะเบียนผู้ป่วยภายใน 28 วัน) ต่อ 1,000 การเกิดมีชีพ การเสียชีวิตหลังส่งต่อที่ไม่ได้บันทึกจะไม่ถูกนับ",
  },
  KPI17: b("มีแบบบันทึกการคัดกรองการได้ยินแต่ยังไม่ได้แม็ปช่องผล"),
  "KPI18.4": b("โมดูล palliative ของ HOSxP ไม่ได้ใช้ ต้องอนุมานจาก Z51.5 และการเยี่ยมบ้าน"),
  "KPI18.5": c("ไม่มีการบันทึก family meeting / ACP ใน HOSxP"),
  "KPI18.7": c("ไม่มีการบันทึก ACP ใน HOSxP"),
  "KPI18.8": b("Z51.5 ร่วมกับรหัสมะเร็งและการจ่ายยาแก้ปวดกลุ่ม opioid"),
  "KPI18.9": c(),
  KPI21: c(),
  KPI22: c("การเสียชีวิตมาจากทะเบียนราษฎร์ ตัวหารเป็นประชากรทั้งอำเภอ แสดงผลที่จังหวัดรายงาน"),
  "KPI22.1": c("การเสียชีวิตมาจากทะเบียนราษฎร์ แสดงผลที่จังหวัดรายงาน"),
  "KPI22.2": b("ผู้พยายามฆ่าตัวตาย X60–X84 นับได้ แต่ตัวหารของจังหวัดเป็นค่าคาดการณ์"),
  KPI23: c("ข้อมูลอยู่ในระบบ บสต. แสดงผลที่จังหวัดรายงาน"),
  KPI25: c(),
  "KPI26.1": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "REPEAT_HBA1C",
    definition: `${DM_REGISTRY} | B = ผู้ป่วยในทะเบียนที่มีผล HbA1c ในปีงบ | A = ใน B ที่ตรวจ HbA1c ซ้ำ | ${REPEAT_RULE} จังหวัดรายงานรายไตรมาสและรวม lab ที่ รพ.สต. บันทึก ตัวเลขจึงต่างได้`,
  },
  "KPI26.2": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "REPEAT_LDL",
    definition: `${DM_REGISTRY} | B = ผู้ป่วยในทะเบียนที่มีผล LDL-C (คำนวณหรือวัดตรง) ในปีงบ | A = ใน B ที่ตรวจ LDL ซ้ำ | ${REPEAT_RULE}`,
  },
  "KPI26.3": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "RLU_HBA1C",
    definition: `${DM_REGISTRY} | B = ผู้ป่วยในทะเบียน | A = ใน B ที่มีผล HbA1c อย่างน้อย 1 ครั้งในปีงบ (นิยามเดียวกับหน้าคัดกรอง)`,
  },
  "KPI26.4": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "RLU_LDL",
    definition: `${DM_REGISTRY} | B = ผู้ป่วยในทะเบียน | A = ใน B ที่มีผล LDL-C อย่างน้อย 1 ครั้งในปีงบ (นิยามเดียวกับหน้าคัดกรอง)`,
  },
  "KPI26.5": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "RLU_CR",
    definition: `${DM_REGISTRY} | B = ผู้ป่วยในทะเบียน | A = ใน B ที่มีผล Creatinine ในเลือดอย่างน้อย 1 ครั้งในปีงบ (นิยามเดียวกับหน้าคัดกรอง)`,
  },
  "KPI26.6": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "REPEAT_CHOL",
    definition: `${HT_REGISTRY} | B = ผู้ป่วยในทะเบียนที่มีผล Total Cholesterol ในปีงบ | A = ใน B ที่ตรวจซ้ำ | ${REPEAT_RULE}`,
  },
  "KPI26.7": {
    group: "A",
    comparability: "direct",
    population: "hospital",
    hospitalKey: "REPEAT_TG",
    definition: `${HT_REGISTRY} | B = ผู้ป่วยในทะเบียนที่มีผล Triglycerides ในปีงบ | A = ใน B ที่ตรวจซ้ำ | ${REPEAT_RULE}`,
  },
  "KPI27.1": c("คะแนนประเมินจาก สปสช. แสดงผลที่จังหวัดรายงาน"),
  KPI30: b("มูลค่ายาสมุนไพรสิทธิ UC ของ รพ. ไม่รวม รพ.สต."),
  KPI31: b("ต้องตกลงนิยามบริการระดับปฐมภูมิของ รพ."),
  KPI32: c("ทะเบียน SMI-V อยู่ในระบบของกรมสุขภาพจิต แสดงผลที่จังหวัดรายงาน"),
  KPI35: c(),
  KPI36: c(),
  "KPI37.2": c(),
  KPI38: c("บริการเกิดที่ รพ.สต. ไม่ใช่ HOSxP ของ รพ. แสดงผลที่จังหวัดรายงาน"),
};

const UNKNOWN: PhsFeasibility = c();

export function feasibilityOf(id: string): PhsFeasibility {
  return PHS_FEASIBILITY[id] ?? UNKNOWN;
}

/** Natural order of KPI ids: KPI02 < KPI07.1 < KPI07.10 < KPI10. */
export function compareKpiId(x: string, y: string): number {
  const parts = (id: string) => id.replace(/^KPI/, "").split(".").map(Number);
  const p = parts(x);
  const q = parts(y);
  for (let i = 0; i < Math.max(p.length, q.length); i++) {
    const a = p[i] ?? -1;
    const b2 = q[i] ?? -1;
    if (a !== b2) return a - b2;
  }
  return 0;
}

/** Excellence code -> Thai label (province codes). */
export const EXCELLENCE_LABELS: Readonly<Record<string, string>> = {
  "PP&P": "PP&P Excellence",
  SE: "Service Excellence",
  PE: "People Excellence",
  GE: "Governance Excellence",
  HRE: "Health-Related Economy Excellence",
};

export const EXCELLENCE_ORDER = ["PP&P", "SE", "PE", "GE", "HRE"] as const;
