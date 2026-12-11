"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAccount } from "@/lib/session";
import { getStore } from "@/lib/store";
import { buildDesign, type Design } from "@/lib/design";
import { reviseTexts } from "@/lib/design/revise";
import { TEMPLATES, THEME_IDS } from "@/lib/design/templates";
import { HEX_RE } from "@/lib/design/color";
import { findWeeklyRec, moveWeeklyRec, swapWeeklyRec, type MoveResult } from "@/lib/weekly";
import { isMockMode } from "@/lib/config";
import { isLocalPhoto } from "@/lib/design/model";
import { isSamplePhoto, pickSamplePhotos } from "@/lib/samples";
import { KINDS } from "@/lib/kinds";
import type { Account } from "@/lib/types";

function findRec(account: Account, recId: string) {
  return findWeeklyRec(account, String(recId));
}

/** "다른 걸로 바꾸기" */
export async function swapRecAction(form: FormData) {
  const account = await getCurrentAccount();
  const recId = String(form.get("recId") ?? "");
  if (!account) return;
  await swapWeeklyRec(account, recId.slice(0, 10), recId);
  revalidatePath("/week");
  revalidatePath("/calendar");
}

/** 달력에서 날짜 옮기기 */
export async function moveRecAction(recId: string, date: string): Promise<MoveResult> {
  const account = await getCurrentAccount();
  if (!account) return { ok: false, error: "다시 로그인해 주세요." };
  const res = await moveWeeklyRec(account, String(recId), String(date));
  if (res.ok) {
    revalidatePath("/calendar");
    revalidatePath("/week");
  }
  return res;
}

/** 올린 사진 + 추천 + 초안 → 처음 완성본 */
export async function buildDesignAction(recId: string, photoIds: string[]): Promise<{ design: Design | null; error: string | null }> {
  const account = await getCurrentAccount();
  if (!account) return { design: null, error: "다시 로그인해 주세요." };
  const found = await findRec(account, recId);
  if (!found) return { design: null, error: "추천을 찾지 못했어요. 이번 주 화면에서 다시 골라 주세요." };
  const store = getStore();
  const profile = await store.getStoreProfile(account.id);
  const input = await store.getMonthlyInput(account.id, found.plan.weekStart.slice(0, 7));
  // 내가 올린 사진만 씁니다 (체험 모드는 휴대폰 브라우저에만 있는 사진 번호도 그대로)
  const mine = (await Promise.all(photoIds.slice(0, 12).map(async (id) => ((isMockMode() && isLocalPhoto(String(id))) || isSamplePhoto(String(id)) || (await store.getPhoto(account.id, String(id))) ? String(id) : null)))).filter((x): x is string => !!x);
  const design = buildDesign({
    recId,
    kindId: found.rec.kindId,
    menu: found.rec.menu ?? found.rec.input,
    draft: found.rec.draft,
    profile,
    input,
    storeName: profile?.storeName || account.name || account.username,
    photoIds: mine,
    theme: profile?.theme,
    color: profile?.color,
  });
  await store.saveDesign(account.id, design);
  revalidatePath(`/create/${recId}`);
  revalidatePath("/week");
  revalidatePath("/calendar");
  return { design, error: null };
}

/** 고친 완성본 저장 (자동 저장) */
export async function saveDesignAction(design: Design): Promise<{ ok: boolean; error?: string }> {
  const account = await getCurrentAccount();
  if (!account) return { ok: false, error: "다시 로그인해 주세요." };
  const found = await findRec(account, design.recId);
  if (!found) return { ok: false, error: "추천을 찾지 못했어요." };
  const valid =
    THEME_IDS.includes(design.theme) &&
    (design.color === undefined || HEX_RE.test(String(design.color))) &&
    Array.isArray(design.slides) &&
    design.slides.length > 0 &&
    design.slides.length <= 12 &&
    design.slides.every((s) => s.template in TEMPLATES && typeof s.texts === "object" && Array.isArray(s.photos) && Object.values(s.texts).every((v) => typeof v === "string" && v.length <= 400));
  if (!valid) return { ok: false, error: "저장할 수 없는 형식이에요." };
  const prev = await getStore().getDesign(account.id, design.recId);
  // 사진은 내가 올린 것만 (다른 사람 사진 번호를 넣어도 화면에 안 나오지만, 저장도 막아요)
  const allowed = new Set([...(prev?.photoIds ?? []), ...design.photoIds]);
  for (const id of design.photoIds) if (!prev?.photoIds.includes(id) && !isSamplePhoto(id) && !(isMockMode() && isLocalPhoto(id)) && !(await getStore().getPhoto(account.id, id))) allowed.delete(id);
  const slides = design.slides.map((s) => ({ ...s, photos: s.photos.map((p) => (p && allowed.has(p.photoId) ? p : null)) }));
  await getStore().saveDesign(account.id, { ...design, slides, photoIds: [...allowed], kindId: found.rec.kindId, original: prev?.original ?? design.original, createdAt: prev?.createdAt ?? design.createdAt, updatedAt: new Date().toISOString() });
  return { ok: true };
}

/** "더 짧게", "가격 빼 줘" → 그 장의 글 고치기 */
export async function reviseSlideAction(recId: string, template: string, texts: Record<string, string>, instruction: string): Promise<{ texts: Record<string, string> | null; error: string | null }> {
  const account = await getCurrentAccount();
  if (!account) return { texts: null, error: "다시 로그인해 주세요." };
  if (!(template in TEMPLATES)) return { texts: null, error: "템플릿을 찾지 못했어요." };
  if (!(await findRec(account, recId))) return { texts: null, error: "추천을 찾지 못했어요." };
  const profile = await getStore().getStoreProfile(account.id);
  return { texts: await reviseTexts(template as keyof typeof TEMPLATES, texts, instruction, profile), error: null };
}

/** "예시 사진으로 먼저 만들어 보기": 메뉴·종류에 맞는 예시 사진으로 완성본 만들기 */
export async function buildSampleDesignAction(recId: string): Promise<{ design: Design | null; error: string | null }> {
  const account = await getCurrentAccount();
  if (!account) return { design: null, error: "다시 로그인해 주세요." };
  const found = await findRec(account, recId);
  if (!found) return { design: null, error: "추천을 찾지 못했어요." };
  const k = KINDS[found.rec.kindId];
  const ids = pickSamplePhotos(account.category, found.rec.kindId, found.rec.menu ?? found.rec.input, Math.max(1, k.photos));
  if (!ids.length) return { design: null, error: "이 업종에 맞는 예시 사진이 아직 없어요. 내 사진을 올려 주세요." };
  return buildDesignAction(recId, ids);
}
