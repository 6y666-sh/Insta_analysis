import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getCurrentAccount } from "@/lib/session";
import { getStore } from "@/lib/store";
import { findWeeklyRec } from "@/lib/weekly";
import { KINDS } from "@/lib/kinds";
import { TEMPLATES } from "@/lib/design/templates";
import { appCardId, makeAppCard, scheduleView } from "@/lib/automation/app-post";
import { automationStore } from "@/lib/automation/storage";
import type { ApprovalCard } from "@/lib/automation/approval";
import { getPlan } from "@/lib/billing";

export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** 스케줄러가 올리는 계정 (cron/publish와 같은 규칙). 다른 계정이면 예약해도 그 계정으로 안 올라가요 */
async function publishAccountId(): Promise<string | undefined> {
  return process.env.AUTOMATION_ACCOUNT_ID || (await getStore().listAccountIds())[0];
}

/**
 * 완성본 → 인스타 예약 게시.
 * 브라우저가 각 장을 1080px JPEG로 그려 보내면, 저장해 주소를 만들고 승인된 예약 카드를 만들어요.
 * 게시 자체는 /api/cron/publish 스케줄러가 예약 시각이 지나면 해요 (이 파일은 발행 API를 부르지 않아요).
 */
export async function POST(req: Request) {
  const account = await getCurrentAccount();
  if (!account) return fail("다시 로그인해 주세요.", 401);
  if (!(await getPlan(account.id)).plan.schedulePost) return fail("인스타 예약 게시는 프로 요금제부터 쓸 수 있어요. 설정 → 요금제에서 올릴 수 있어요.", 403);
  const form = await req.formData();
  const recId = String(form.get("recId") ?? "");
  if (form.get("confirmed") !== "on") return fail("공개 게시되고 되돌릴 수 없다는 것을 확인해 주세요.");
  if (account.id !== (await publishAccountId())) return fail("이 계정은 예약 발행 대상 계정이 아니에요 (AUTOMATION_ACCOUNT_ID 확인).");

  const found = await findWeeklyRec(account, recId);
  if (!found) return fail("추천을 찾지 못했어요. 달력에서 다시 열어 주세요.", 404);
  const { rec } = found;

  const prev = await automationStore.getCard(appCardId(recId));
  if (prev?.status === "published") return fail("이 게시물은 이미 올렸어요.");

  let templates: string[];
  try {
    templates = JSON.parse(String(form.get("templates") ?? "[]"));
  } catch {
    return fail("이미지 정보를 읽지 못했어요.");
  }
  const files = form.getAll("image").filter((f): f is File => f instanceof File);
  if (!files.length || files.length !== templates.length || !templates.every((t) => t in TEMPLATES)) return fail("이미지를 만들지 못했어요. 다시 눌러 주세요.");
  for (const f of files) {
    if (f.type !== "image/jpeg") return fail("이미지는 JPEG만 올릴 수 있어요.");
    if (f.size > MAX_BYTES) return fail("이미지가 너무 커요 (한 장 8MB까지).");
  }
  const images = templates.map((t) => ({ width: TEMPLATES[t as keyof typeof TEMPLATES].width, height: TEMPLATES[t as keyof typeof TEMPLATES].height }));
  const base = {
    recId,
    date: String(form.get("date") ?? ""),
    time: String(form.get("time") ?? ""),
    format: rec.format,
    topic: [KINDS[rec.kindId].label, rec.menu ?? rec.input].filter(Boolean).join(" · "),
    caption: String(form.get("caption") ?? "").trim(),
    hashtags: String(form.get("hashtags") ?? "").split(/[\s,]+/),
    images,
    by: account.username,
  };

  // 저장 전에 먼저 검사 (빈칸·금지어·시각) → 통과하면 이미지 저장
  const pre = makeAppCard({ ...base, imageUrls: files.map(() => "pending") });
  if ("error" in pre) return fail(pre.error);

  // 인스타 서버가 예약 시각 뒤에도 가져갈 수 있게 넉넉히 (예약까지 + 7일)
  const expires = Math.max(0, Date.parse(pre.card.action.post.scheduled_at) - Date.now()) / 1000 + 7 * 86400;
  const imageUrls: string[] = [];
  try {
    for (const f of files) imageUrls.push((await getStore().savePublishImage(account.id, new Uint8Array(await f.arrayBuffer()), expires)).url);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "이미지를 저장하지 못했어요.", 500);
  }
  const made = makeAppCard({ ...base, imageUrls });
  if ("error" in made) return fail(made.error);
  await automationStore.saveCard(made.card);
  revalidatePath("/automation");
  revalidatePath("/calendar");
  return NextResponse.json({ ok: true, schedule: scheduleView(made.card), expected: made.card.expected_state.text });
}

/** 예약 취소: 아직 안 올라간 것만 */
export async function DELETE(req: Request) {
  const account = await getCurrentAccount();
  if (!account) return fail("다시 로그인해 주세요.", 401);
  const recId = new URL(req.url).searchParams.get("recId") ?? "";
  if (!(await findWeeklyRec(account, recId))) return fail("추천을 찾지 못했어요.", 404);
  const card = await automationStore.getCard(appCardId(recId));
  if (!card || card.status !== "approved") return fail(card?.status === "published" ? "이미 올라가서 취소할 수 없어요. 인스타 앱에서 지워 주세요." : "취소할 예약이 없어요.");
  const next: ApprovalCard = { ...card, status: "rejected", decision: { value: "reject", by: account.username, at: new Date().toISOString(), note: "앱에서 예약 취소" } };
  await automationStore.saveCard(next);
  revalidatePath("/automation");
  revalidatePath("/calendar");
  return NextResponse.json({ ok: true, schedule: scheduleView(next) });
}
