import { Jua } from "next/font/google";

/**
 * 시안처럼 동글동글한 제목 글씨 (Google Fonts "Jua", 무료·상업 사용 가능 OFL).
 * 휴대폰 시작 화면·튜토리얼·플랜·로그인·홈 제목에만 써요. 본문은 Pretendard 그대로.
 */
export const roundFont = Jua({ weight: "400", subsets: ["latin"], display: "swap", preload: false, variable: "--font-round" });
