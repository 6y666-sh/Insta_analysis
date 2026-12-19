/** 로그·알림 메일에 비밀 값과 개인정보가 섞이지 않게 가려요 (monitoring/mcp/redact.py 와 같은 규칙 + 이메일·긴 숫자) */
const PATTERNS: [RegExp, string][] = [
  [/sk-ant-[\w-]{10,}/g, "sk-ant-***"],
  [/sk-[A-Za-z0-9]{20,}/g, "sk-***"],
  [/\b(?:test|live)_(?:g?[cs]k)_\w{8,}/g, "<toss-key>"],
  [/((?:bearer|basic)\s+)[\w.+/=-]{10,}/gi, "$1***"],
  [/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, "<jwt>"],
  [/\bEAA[A-Za-z0-9]{20,}/g, "<meta-token>"],
  [/\bIG[A-Za-z0-9]{30,}/g, "<ig-token>"],
  [/((?:password|passwd|secret|token|api_?key|auth_?key|billing_?key|customer_?key)["']?\s*[:=]\s*["']?)[^\s"'&,}]+/gi, "$1***"],
  [/([?&]code=)[^\s&"']+/gi, "$1***"],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<email>"],
  [/\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{2,4}\b/g, "<number>"],
  [/\b01\d[ -]?\d{3,4}[ -]?\d{4}\b/g, "<phone>"],
];

export function redact(text: string): string {
  return PATTERNS.reduce((t, [re, to]) => t.replace(re, to), text);
}
