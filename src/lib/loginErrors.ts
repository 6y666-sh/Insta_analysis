/** Facebook 로그인(인스타 연결) 실패 이유 → 사장님께 보여 줄 말 */
export const LOGIN_ERRORS: Record<string, string> = {
  state: "로그인 요청이 만료됐어요. 다시 시도해 주세요.",
  denied: "Facebook 로그인을 취소하셨어요.",
  no_instagram: "Facebook 페이지에 연결된 인스타 비즈니스 계정을 찾지 못했어요. 인스타를 비즈니스 계정으로 바꾸고 페이지와 연결해 주세요.",
  failed: "인스타 연결에 실패했어요. 잠시 후 다시 시도해 주세요.",
};
