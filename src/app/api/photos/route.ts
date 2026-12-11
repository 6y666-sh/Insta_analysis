import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/session";
import { getStore } from "@/lib/store";

/** 사진 한 장 최대 크기 (휴대폰에서 줄여서 올리므로 보통 1MB 안팎) */
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** 사장님 사진 올리기: 본인 계정에만 저장, 주소는 본인만 열 수 있어요 */
export async function POST(req: Request) {
  const account = await getCurrentAccount();
  if (!account) return NextResponse.json({ error: "다시 로그인해 주세요." }, { status: 401 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "사진을 골라 주세요." }, { status: 400 });
  if (!TYPES.includes(file.type)) return NextResponse.json({ error: "JPG·PNG·WEBP 사진만 올릴 수 있어요." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "사진이 너무 커요 (8MB까지)." }, { status: 400 });
  const { id } = await getStore().savePhoto(account.id, { mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
  return NextResponse.json({ id, url: `/api/photos/${id}` });
}
