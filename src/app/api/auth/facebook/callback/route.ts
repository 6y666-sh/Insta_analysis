import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, fetchFacebookUserId, findInstagramAccount } from "@/lib/instagram/oauth";
import { getStore } from "@/lib/store";
import { setSession } from "@/lib/session";
import { collectForAccount } from "@/lib/collect";
import { safeNext } from "@/lib/safeNext";
import { appRedirectUrl } from "@/lib/config";

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  // 실패하면 첫 화면(휴대폰은 로그인 화면)에서 이유를 보여 주고, 성공하면 원래 가려던 화면(없으면 홈)으로 가요
  const home = (error?: string) =>
    NextResponse.redirect(appRedirectUrl(error ? `/?error=${error}` : (safeNext(req.cookies.get("ia_after_login")?.value) ?? "/"), req.url));
  if (url.searchParams.get("error")) return home("denied");

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!state || !code || state !== req.cookies.get("ia_oauth_state")?.value) return home("state");

  try {
    const token = await exchangeCode(code);
    const ig = await findInstagramAccount(token.accessToken);
    if (!ig) return home("no_instagram");
    const account = await getStore().upsertAccountFromLogin({
      igUserId: ig.igUserId,
      username: ig.username,
      name: ig.name,
      profilePictureUrl: ig.profilePictureUrl,
      fbPageId: ig.pageId,
      fbUserId: await fetchFacebookUserId(token.accessToken),
      accessToken: token.accessToken,
      tokenExpiresAt: token.expiresAt,
    });
    await setSession(account.id);
    // 첫 연결 시 내 계정 데이터를 바로 한 번 수집 (실패해도 로그인은 진행)
    await collectForAccount(account.id).catch((e) => console.error("첫 수집 실패", e));
    const res = home();
    res.cookies.delete("ia_oauth_state");
    res.cookies.delete("ia_after_login");
    return res;
  } catch (e) {
    console.error("Facebook 로그인 처리 실패", e);
    return home("failed");
  }
}
