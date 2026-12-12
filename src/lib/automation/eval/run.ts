import { checkContent, INJECTION_RE } from "../checks";
import { CHECK_CASES, INJECTION_CASES } from "./cases";

/** 평가 세트 실행: 규칙을 바꾸기 전후로 돌려서 점수를 비교해요 */
export function runCheckEval() {
  const failures: { id: string; why: string }[] = [];
  for (const c of CHECK_CASES) {
    const r = checkContent(c.input);
    const codes = [...r.hard, ...r.warnings].map((v) => v.code);
    if (r.ok !== c.expect.ok) failures.push({ id: c.id, why: `ok=${r.ok} (기대 ${c.expect.ok}) ${codes.join(",")}` });
    for (const code of c.expect.codes ?? []) if (!codes.includes(code)) failures.push({ id: c.id, why: `${code} 없음` });
    for (const code of c.expect.notCodes ?? []) if (codes.includes(code)) failures.push({ id: c.id, why: `${code} 오탐` });
  }
  for (const c of INJECTION_CASES) {
    const hit = INJECTION_RE.test(c.text);
    if (hit !== c.excluded) failures.push({ id: c.id, why: `제외=${hit} (기대 ${c.excluded})` });
  }
  const total = CHECK_CASES.length + INJECTION_CASES.length;
  const failedIds = new Set(failures.map((f) => f.id));
  return { total, passed: total - failedIds.size, rate: (total - failedIds.size) / total, failures };
}
