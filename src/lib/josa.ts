/** 받침 유무에 맞는 조사를 붙입니다. 한글이 아니면 받침 없는 쪽(또는 병기)을 씁니다. */
function batchim(word: string): number | null {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return null;
  return code % 28;
}

export const eunNeun = (w: string) => `${w}${batchim(w) ? "은" : "는"}`;
export const iGa = (w: string) => `${w}${batchim(w) ? "이" : "가"}`;
export const eulReul = (w: string) => `${w}${batchim(w) ? "을" : "를"}`;
/** 로/으로 — ㄹ 받침은 "로" */
export const euroRo = (w: string) => {
  const b = batchim(w);
  return `${w}${b && b !== 8 ? "으로" : "로"}`;
};
export const ieyo = (w: string) => `${w}${batchim(w) ? "이에요" : "예요"}`;
