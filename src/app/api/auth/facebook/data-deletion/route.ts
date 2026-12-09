import { NextResponse } from "next/server";
import { appUrl, requireEnv } from "@/lib/config";
import { hmac, safeEqual } from "@/lib/crypto";
import { getStore } from "@/lib/store";

/**
 * Meta 데이터 삭제 콜백. 사용자가 Facebook에서 앱을 삭제하면 signed_request가 옵니다.
 * user_id(앱 범위 Facebook 사용자 ID)로 계정을 찾아 모든 데이터를 삭제합니다.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const signed = String(form.get("signed_request") ?? "");
  const [sig, payload] = signed.split(".");
  if (!sig || !payload || !safeEqual(sig, hmac(requireEnv("META_APP_SECRET"), payload))) {
    return NextResponse.json({ error: "invalid signed_request" }, { status: 400 });
  }
  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { user_id?: string };
  if (data.user_id) await getStore().deleteAccountByFbUserId(data.user_id);
  const code = `del_${Date.now().toString(36)}`;
  return NextResponse.json({ url: `${appUrl()}/data-deletion?code=${code}`, confirmation_code: code });
}
