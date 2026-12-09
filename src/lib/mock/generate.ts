import type { Category, ContentType, DailySnapshot, MyPost, Post, Profile } from "../types";
import { addDays, kstDate, kstMidnight } from "../dates";

/** 같은 아이디면 항상 같은 데이터가 나오도록 하는 시드 난수 */
function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOPICS: Record<Category, { caption: string; tags: string[] }[]> = {
  cafe: [
    { caption: "겨울 한정 딸기 라떼가 나왔어요 🍓 생딸기를 듬뿍 갈아 넣었습니다", tags: ["딸기라떼", "겨울신메뉴", "카페신메뉴"] },
    { caption: "오늘 구운 소금빵, 오후 2시면 품절돼요! 서둘러 주세요", tags: ["소금빵", "빵스타그램", "베이커리카페"] },
    { caption: "창가 자리 햇살 맛집 ☀️ 노트북 하기 좋은 조용한 오전", tags: ["카공", "카페투어", "감성카페"] },
    { caption: "12월 한 달간 스탬프 2배 이벤트! 친구와 함께 오시면 쿠키 증정", tags: ["카페이벤트", "스탬프이벤트", "동네카페"] },
    { caption: "바리스타가 직접 로스팅한 이번 주 싱글 오리진: 에티오피아 구지", tags: ["핸드드립", "스페셜티커피", "로스터리카페"] },
    { caption: "크리스마스 홀케이크 예약 받습니다 🎄 12/20까지 DM 주세요", tags: ["크리스마스케이크", "케이크예약", "홀케이크"] },
    { caption: "라떼아트 만드는 과정 영상으로 담아 봤어요", tags: ["라떼아트", "바리스타", "카페일상"] },
    { caption: "강아지와 함께 오실 수 있는 테라스 자리 준비했어요 🐶", tags: ["애견동반카페", "테라스카페", "동네카페"] },
  ],
  nail: [
    { caption: "겨울 시즌 자석젤 신상 컬러 10종 들어왔어요 ✨", tags: ["자석젤", "겨울네일", "네일아트"] },
    { caption: "연말 파티 네일 디자인 모음 — 골드 포인트로 화려하게", tags: ["연말네일", "파티네일", "네일디자인"] },
    { caption: "첫 방문 고객 젤네일 20% 할인 이벤트 진행 중이에요", tags: ["네일이벤트", "젤네일", "동네네일"] },
    { caption: "손톱이 짧아도 예쁜 숏네일 디자인 추천", tags: ["숏네일", "심플네일", "오피스네일"] },
    { caption: "케어부터 아트까지 시술 과정 영상 💅", tags: ["네일케어", "네일영상", "네일아트"] },
    { caption: "크리스마스 트리 네일 예약 오픈했습니다 🎄", tags: ["크리스마스네일", "네일예약", "겨울네일"] },
  ],
  beauty: [
    { caption: "자연스러운 속눈썹 펌 비포 애프터 👀", tags: ["속눈썹펌", "래쉬리프트", "비포애프터"] },
    { caption: "겨울철 건조한 피부를 위한 수분 관리 코스 오픈", tags: ["피부관리", "수분관리", "겨울피부"] },
    { caption: "레이어드컷 + 뿌리볼륨펌 시술 영상", tags: ["레이어드컷", "볼륨펌", "헤어스타그램"] },
    { caption: "12월 재방문 고객 클리닉 무료 서비스 이벤트", tags: ["뷰티이벤트", "헤어클리닉", "동네미용실"] },
    { caption: "속눈썹 연장 리터치 주기와 관리법 알려 드려요", tags: ["속눈썹연장", "뷰티팁", "속눈썹관리"] },
    { caption: "연말 모임 전 원데이 피부 진정 관리", tags: ["연말관리", "진정관리", "피부관리"] },
  ],
};

const LOCAL_TAGS = ["망원동", "합정", "연남동", "성수동"];

function pickType(r: () => number, mix: [number, number, number]): ContentType {
  const x = r();
  if (x < mix[0]) return "photo";
  if (x < mix[0] + mix[1]) return "reels";
  return "carousel";
}

export interface MockAccountData {
  profile: Profile;
  snapshots: DailySnapshot[];
  posts: Post[];
}

export interface MockOptions {
  category: Category;
  days: number;
  now: Date;
  /** 주당 평균 게시물 수 */
  postsPerWeek?: number;
  baseFollowers?: number;
  /** [사진, 릴스] 비율, 나머지는 캐러셀 */
  mix?: [number, number, number];
  displayName?: string;
}

export function generateAccount(username: string, opts: MockOptions): MockAccountData {
  const r = rng(seedFrom(username));
  const postsPerWeek = opts.postsPerWeek ?? 1 + Math.floor(r() * 5);
  const baseFollowers = opts.baseFollowers ?? 800 + Math.floor(r() * 6000);
  const dailyGrowth = 0.0005 + r() * 0.004;
  const mix = opts.mix ?? [0.3 + r() * 0.3, 0.15 + r() * 0.35, 0];
  mix[2] = Math.max(0, 1 - mix[0] - mix[1]);
  const local = LOCAL_TAGS[Math.floor(r() * LOCAL_TAGS.length)];
  const topics = TOPICS[opts.category];

  const today = kstDate(opts.now);
  const firstDay = addDays(today, -(opts.days - 1));
  const snapshots: DailySnapshot[] = [];
  const posts: Post[] = [];
  let followers = baseFollowers;
  // 게시물이 팔로워를 끌어오는 효과는 다음 날 나타나게 (릴스가 가장 큼)
  let pending = 0; // 어제 올린 게시물 효과
  let gainToday = 0;
  let mediaCount = 60 + Math.floor(r() * 300);

  for (let i = 0; i < opts.days; i++) {
    const day = addDays(firstDay, i);
    const postsToday = r() < postsPerWeek / 7 ? 1 : 0;
    for (let k = 0; k < postsToday; k++) {
      const topic = topics[Math.floor(r() * topics.length)];
      const type = pickType(r, mix as [number, number, number]);
      const hour = 9 + Math.floor(r() * 12);
      const ts = new Date(kstMidnight(day).getTime() + hour * 3600000 + Math.floor(r() * 60) * 60000);
      if (ts > opts.now) continue;
      const typeBoost = type === "reels" ? 2.1 : type === "carousel" ? 1.35 : 1;
      const eventBoost = /이벤트|할인|예약/.test(topic.caption) ? 1.4 : 1;
      const rate = (0.012 + r() * 0.03) * typeBoost * eventBoost;
      const likes = Math.round(followers * rate);
      const tags = [...topic.tags, `${local}${opts.category === "cafe" ? "카페" : opts.category === "nail" ? "네일" : "뷰티"}`];
      posts.push({
        id: `${username}_${day}_${k}`,
        ownerUsername: username,
        caption: `${topic.caption}\n\n${tags.map((t) => `#${t}`).join(" ")}`,
        timestamp: ts.toISOString(),
        contentType: type,
        likeCount: likes,
        commentsCount: Math.round(likes * (0.03 + r() * 0.08)),
        viewCount: type === "reels" ? Math.round(followers * (0.6 + r() * 2.5)) : null,
        permalink: `https://www.instagram.com/${username}/`,
      });
      mediaCount += 1;
      gainToday += type === "reels" ? 12 + r() * 30 : type === "carousel" ? 3 + r() * 10 : r() * 4;
    }
    followers = Math.round(followers * (1 + dailyGrowth + (r() - 0.5) * 0.002) + pending);
    pending = gainToday;
    gainToday = 0;
    snapshots.push({ date: day, followersCount: followers, mediaCount });
  }

  return {
    profile: {
      igUserId: `mock_${seedFrom(username)}`,
      username,
      name: opts.displayName ?? username.replace(/_/g, " "),
      profilePictureUrl: null,
      followersCount: followers,
      mediaCount,
    },
    snapshots,
    posts: posts.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
  };
}

/** 내 게시물에는 인사이트(도달·조회·저장·공유)를 붙입니다 */
export function withMockInsights(posts: Post[], followers: number): MyPost[] {
  return posts.map((p) => {
    const r = rng(seedFrom(p.id));
    const reach = Math.round(followers * (0.25 + r() * 0.6) * (p.contentType === "reels" ? 2.2 : 1));
    return {
      ...p,
      reach,
      views: Math.round(reach * (1.2 + r() * 0.8)),
      saved: Math.round(p.likeCount * (0.05 + r() * 0.2)),
      shares: Math.round(p.likeCount * (0.02 + r() * 0.1)),
    };
  });
}

/** 목업 모드에서 개인 계정을 등록하면 어떻게 보이는지 보여 주기 위한 규칙 */
export function isMockPersonalAccount(username: string): boolean {
  return /^(personal|private)|_personal$/.test(username);
}
