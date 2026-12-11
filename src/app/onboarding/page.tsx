import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { loadAccountData } from "@/lib/data";
import { extractHashtags } from "@/lib/analytics";
import { CATEGORY_LABEL, type Category } from "@/lib/types";
import { TONES, TONE_IDS, type StoreProfile } from "@/lib/profile/types";
import { saveStoreProfileAction } from "@/app/actions";
import { THEMES, THEME_IDS } from "@/lib/design/templates";

export const dynamic = "force-dynamic";

// 메뉴 추천에서 뺄 흔한 태그 (동네·업종·일반어)
const GENERIC_TAG = /카페|네일|뷰티|추천|스타그램|맛집|투어|감성|일상|동$|역$|구$|이벤트|예약|신메뉴|시즌|겨울|여름|봄|가을|크리스마스|연말|동반|테라스|카공/;

/** 내 게시물 해시태그에서 메뉴 이름 후보 찾기 (사장님은 확인만) */
async function suggestMenus(accountId: string, category: Category): Promise<string[]> {
  const account = await getStore().getAccount(accountId);
  if (!account) return [];
  const data = await loadAccountData({ ...account, category }, 60);
  const counts = new Map<string, number>();
  for (const p of data.me.posts) for (const t of extractHashtags(p.caption)) if (!GENERIC_TAG.test(t) && t.length <= 10) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 5);
}

function Step({ n, title, desc, children }: { n: number; title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue-600 text-sm font-bold text-white">{n}</span>
        <h2 className="text-base font-bold text-neutral-900">{title}</h2>
      </div>
      {desc && <p className="mt-1 text-xs text-neutral-500">{desc}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const input = "w-full rounded-xl border border-neutral-300 px-3 py-2.5 text-[15px]";

function Choice({ name, value, checked, children, type = "radio" }: { name: string; value?: string; checked: boolean; children: React.ReactNode; type?: "radio" | "checkbox" }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-neutral-200 p-3 has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50">
      <input type={type} name={name} value={value} defaultChecked={checked} className="mt-1 h-4 w-4 shrink-0 accent-blue-600" />
      <span className="min-w-0 text-sm text-neutral-900">{children}</span>
    </label>
  );
}

export default async function OnboardingPage() {
  const account = await requireAccount();
  const saved = await getStore().getStoreProfile(account.id);
  const suggested = saved ? [] : await suggestMenus(account.id, account.category);
  const p: StoreProfile = saved ?? {
    storeName: account.name ?? account.username,
    area: "",
    menus: suggested.map((name) => ({ name, price: "" })),
    tone: "warm",
    emoji: "many",
    canShoot: { kitchen: true, customers: false, ownerFace: false, video: true },
    shootsPerMonth: 4,
    bannedWords: [],
    updatedAt: "",
  };
  const menus = Array.from({ length: 5 }, (_, i) => p.menus[i] ?? { name: "", price: "" });

  return (
    <form action={saveStoreProfileAction} className="space-y-4">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900">{saved ? "가게 정보 고치기" : "가게 정보, 5분이면 끝나요"}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          같은 업종에서 잘된 게시물의 공식을 우리 가게 메뉴·말투로 바꿔 한 달 치 게시물을 만들어 드려요. 대부분 고르기만 하면 돼요.
        </p>
      </header>

      <Step n={1} title="인스타 연결" desc="연결한 계정의 게시물로 메뉴 후보를 미리 채워 뒀어요.">
        <p className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">✓ @{account.username} 연결됨</p>
      </Step>

      <Step n={2} title="업종과 동네">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
            <Choice key={c} name="category" value={c} checked={account.category === c}>
              {CATEGORY_LABEL[c].split("(")[0]}
            </Choice>
          ))}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-neutral-500">
            가게 이름
            <input name="storeName" defaultValue={p.storeName} className={`${input} mt-1`} required maxLength={40} />
          </label>
          <label className="text-xs text-neutral-500">
            동네 (동네 해시태그에 써요)
            <input name="area" defaultValue={p.area} placeholder="예: 망원동" className={`${input} mt-1`} maxLength={20} />
          </label>
        </div>
      </Step>

      <Step n={3} title="대표 메뉴 (디자인·시술)" desc={suggested.length ? "내 게시물 해시태그에서 찾은 후보예요. 맞는지 보고 고쳐 주세요." : "3~5개면 충분해요. 가격은 비워 두면 캡션에 [가격]으로 남겨요."}>
        <div className="space-y-2">
          {menus.map((m, i) => (
            <div key={i} className="grid grid-cols-[1fr_7.5rem] gap-2">
              <input name={`menu${i}`} defaultValue={m.name} placeholder={i === 0 ? "예: 소금빵" : ""} className={input} maxLength={40} aria-label={`메뉴 ${i + 1}`} />
              <input name={`price${i}`} defaultValue={m.price} placeholder="가격" className={input} maxLength={20} aria-label={`메뉴 ${i + 1} 가격`} />
            </div>
          ))}
        </div>
      </Step>

      <Step n={4} title="말투" desc="우리 가게와 가장 비슷한 말투를 골라 주세요. 캡션·릴스 자막이 이 말투로 써져요.">
        <div className="grid gap-2 sm:grid-cols-2">
          {TONE_IDS.map((t) => (
            <Choice key={t} name="tone" value={t} checked={p.tone === t}>
              <span className="font-semibold">{TONES[t].label}</span>
              <span className="mt-0.5 block text-neutral-600">“{TONES[t].samples[account.category]}”</span>
            </Choice>
          ))}
        </div>
        <details className="mt-2 rounded-xl border border-neutral-200 p-3" open={!!p.toneSample}>
          <summary className="cursor-pointer text-sm font-semibold text-neutral-900">맞는 말투가 없나요? 내 평소 글 붙여넣기 (선택)</summary>
          <p className="mt-1 text-xs text-neutral-500">예전에 올린 게시물 글 1~2개를 넣어 주시면 AI가 문장 길이·끝맺음·이모지 쓰는 습관을 따라 써요. 위에서 고른 말투보다 이 글을 먼저 따라요.</p>
          <textarea name="toneSample" defaultValue={p.toneSample ?? ""} rows={4} maxLength={600} placeholder="예: 오늘도 문 열었어요 ☕ 비 오는 날엔 따뜻한 라떼 어떠세요?" className={`${input} mt-2`} />
        </details>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Choice name="emoji" value="many" checked={p.emoji === "many"}>
            이모지 적당히 ✨
          </Choice>
          <Choice name="emoji" value="few" checked={p.emoji === "few"}>
            이모지 거의 없이
          </Choice>
        </div>
      </Step>

      <Step n={5} title="찍을 수 있는 것" desc="안 되는 장면이 들어간 공식은 빼고 만들어요.">
        <div className="grid grid-cols-2 gap-2">
          <Choice type="checkbox" name="video" checked={p.canShoot.video}>
            짧은 영상(릴스)
          </Choice>
          <Choice type="checkbox" name="kitchen" checked={p.canShoot.kitchen}>
            만드는 곳 (주방·시술대)
          </Choice>
          <Choice type="checkbox" name="customers" checked={p.canShoot.customers}>
            손님 (허락받고)
          </Choice>
          <Choice type="checkbox" name="ownerFace" checked={p.canShoot.ownerFace}>
            사장님 얼굴
          </Choice>
        </div>
        <label className="mt-3 block text-xs text-neutral-500">
          한 달에 촬영할 수 있는 횟수
          <select name="shootsPerMonth" defaultValue={String(p.shootsPerMonth)} className={`${input} mt-1`}>
            <option value="2">2번</option>
            <option value="4">4번 (추천)</option>
            <option value="8">8번</option>
          </select>
        </label>
        <label className="mt-3 block text-xs text-neutral-500">
          매주 추천 받을 게시물 수
          <select name="postsPerWeek" defaultValue={String(p.postsPerWeek ?? 3)} className={`${input} mt-1`}>
            <option value="2">2개</option>
            <option value="3">3개 (한 달 12개, 추천)</option>
            <option value="5">5개</option>
          </select>
        </label>
        <p className="mt-3 text-xs text-neutral-500">완성 이미지 기본 색</p>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {THEME_IDS.map((t) => (
            <Choice key={t} name="theme" value={t} checked={(p.theme ?? "cream") === t}>
              {THEMES[t].label}
            </Choice>
          ))}
        </div>
      </Step>

      <Step n={6} title="쓰면 안 되는 말 (선택)" desc="캡션과 해시태그에서 빼 드려요. 쉼표로 나눠 주세요.">
        <input name="bannedWords" defaultValue={p.bannedWords.join(", ")} placeholder="예: 최고, 1등" className={input} maxLength={200} />
      </Step>

      <button type="submit" className="w-full rounded-2xl bg-blue-600 py-4 text-base font-bold text-white shadow-sm">
        저장하고 이번 주 게시물 보기
      </button>
      <p className="text-center text-xs text-neutral-500">매달 1일에는 신메뉴·행사·쉬는 날만 1분 동안 물어볼게요.</p>
    </form>
  );
}
