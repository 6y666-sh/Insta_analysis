import { modelFor, noteFallback, trackUsage } from "@/lib/ai/models";
import { aiClient } from "@/lib/ai/client";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { aiEnabled } from "../config";
import { TONES, normalizeTone, type StoreProfile } from "../profile/types";
import { applyStyle } from "../monthly/draft";
import { TEMPLATES, type TemplateId } from "./templates";
import { ruleRevise } from "./model";

const ReviseSchema = z.object({
  fields: z.array(z.object({ key: z.string(), value: z.string() })).describe("고친 칸들. 받은 key를 그대로 씀"),
});

const SYSTEM = `당신은 동네 가게 사장님의 인스타 이미지 속 글을 고쳐 주는 도구입니다.
사장님의 요청대로 칸의 글을 고칩니다.
- 칸마다 정해진 글자 수(max)를 넘기지 않습니다.
- 가격·날짜·수량·후기처럼 사장님이 정할 내용은 지어내지 않습니다. 원래 값을 그대로 두거나 [가격]처럼 빈칸으로 둡니다.
- 사장님이 고른 말투를 따릅니다.
- 쓰면 안 되는 말은 쓰지 않습니다.
- 요청과 상관없는 칸은 원래 글 그대로 돌려줍니다.`;

/** "더 짧게", "가격 빼 줘" 같은 말로 한 장의 글 고치기. AI 키가 없으면 간단한 규칙으로 */
export async function reviseTexts(template: TemplateId, texts: Record<string, string>, instruction: string, profile: StoreProfile | null): Promise<Record<string, string>> {
  const clean = instruction.trim().slice(0, 200);
  if (!clean) return texts;
  if (!aiEnabled()) return ruleRevise(texts, clean);
  try {
    const tone = TONES[normalizeTone(profile?.tone)];
    const fields = TEMPLATES[template].fields.map((f) => ({ key: f.key, 설명: f.label, max: f.max, 지금: texts[f.key] ?? "" }));
    const response = await aiClient("revise").beta.messages.parse({
      model: await modelFor("revise"),
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: "low", format: betaZodOutputFormat(ReviseSchema) },
      messages: [{ role: "user", content: JSON.stringify({ 요청: clean, 말투: { 이름: tone.label, 설명: tone.guide }, 쓰면안되는말: profile?.bannedWords ?? [], 칸: fields }) }],
    });
    trackUsage(response.usage);
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      noteFallback();
      return ruleRevise(texts, clean);
    }
    const out = { ...texts };
    for (const f of response.parsed_output.fields) if (f.key in out) out[f.key] = applyStyle(f.value, profile);
    return out;
  } catch (e) {
    console.error("글 고치기 실패, 규칙으로 대체합니다", e);
    noteFallback();
    return ruleRevise(texts, clean);
  }
}
