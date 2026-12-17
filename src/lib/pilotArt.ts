/**
 * 인스타 파일럿 병아리 그림 모음 (public/pilot/)
 *
 * 그림을 바꿀 때는 같은 이름으로 public/pilot/ 파일만 덮어쓰면 돼요.
 * 크기(가로·세로 비율)가 달라지면 아래 ratio만 고쳐 주세요.
 * - walk.webp 는 걷는 그림 5장을 가로로 이어 붙인 한 장이에요 (한 칸 = dizzy.webp 와 같은 크기).
 * - 지금 그림의 카메라 모양은 인스타그램 공식 로고라서, 정식 출시 전에 다른 무늬로 바꾼 그림으로 교체해야 해요.
 */
export const PILOT_ART = {
  /** 비행기 타고 손 흔드는 병아리 (첫 화면·마지막 튜토리얼·로그인·홈) */
  fly: { src: "/pilot/fly.webp", ratio: 540 / 386},
  /** 비행기 뒤 하트 꼬리 */
  trail: { src: "/pilot/trail.webp", ratio: 224 / 209 },
  /** "인스타 파일럿" 글씨 로고 */
  logo: { src: "/pilot/logo.webp", ratio: 718 / 151 },
  /** 걷는 그림 5장 (가로로 이어 붙임) */
  walk: { src: "/pilot/walk.webp", frames: 5 },
  /** 어질어질 서 있는 병아리 (걷기 한 칸과 같은 크기) */
  dizzy: { src: "/pilot/dizzy.webp", ratio: 246 / 312 },
  /** 털썩 쓰러진 병아리 */
  fallen: { src: "/pilot/fallen.webp", ratio: 322 / 259},
  /** 비행기를 발견한 병아리 */
  notice: { src: "/pilot/notice.webp", ratio: 242 / 312},
  /** 세워 둔 비행기 */
  plane: { src: "/pilot/plane.webp", ratio: 304 / 257},
} as const;

/** 튜토리얼을 끝까지 봤는지 기억하는 브라우저 저장소 키 */
export const TUTORIAL_DONE_KEY = "ip_tutorial_done";
