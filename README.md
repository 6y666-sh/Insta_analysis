# 동네 인스타 비교 (Insta_analysis)

카페·네일·뷰티 사장님이 동네 경쟁 가게 3곳의 인스타그램을 매일 자동으로 모아 비교하고,
매주 월요일 플랫폼 안에서 주간 리포트와 "다음 주에 뭘 올릴지" AI 제안 3개를 받는 서비스의 MVP입니다.

- 공식 **Instagram API with Facebook Login**(Graph API)만 사용합니다.
- 경쟁 가게는 **Business Discovery**로 공개 지표만 조회합니다. 개인 계정 추적·스크래핑은 하지 않습니다.
- 리포트는 이메일·알림톡 없이 **플랫폼 안에서만** 보여 주고, 지난 리포트는 계속 보관합니다.

## 바로 체험하기 (목업 모드)

API 키가 하나도 없어도 예시 데이터로 모든 화면이 동작합니다.

```bash
npm install
cp .env.example .env.local   # MOCK_MODE=true 그대로 두기
npm run dev                  # http://localhost:3000
```

- 데모 가게 `@my_cafe_demo`와 경쟁 가게 3곳의 60일치 예시 데이터가 자동으로 만들어집니다.
- 설정 화면에서 경쟁 가게를 지우고 아무 아이디나 넣으면 예시 데이터로 등록됩니다.
  `personal_`로 시작하는 아이디는 "개인 계정이라 비교할 수 없음"으로 처리돼 오류 화면을 볼 수 있습니다.
- 목업 데이터는 메모리에만 있어서 서버를 다시 켜면 처음 상태로 돌아갑니다.

## 화면

| 경로 | 내용 |
|---|---|
| `/` | 연결 전: 소개 + Facebook 로그인 / 연결 후: 이번 주 리포트 요약, AI 제안 3개, 내 팔로워·업로드 수, 토큰 만료 7일 전 재연결 안내 |
| `/analysis` | 경쟁 비교: 팔로워 추이(30일 전 대비 증감률), 게시물 빈도(4주 평균), 인기 게시물 TOP 10(팔로워 대비 참여율), 해시태그(자주 쓰는·반응 좋은), 콘텐츠 유형 비교 |
| `/my-posts` | 내 게시물 성과(도달·조회·저장·공유), 내 팔로워 추이 |
| `/reports`, `/reports/[주 시작일]` | 주간 리포트 목록과 상세(가게별 요약, 최고 반응 경쟁 게시물, 내 최고 게시물, AI 제안 3개) |
| `/inspire/[경쟁 가게]/[게시물]` | 비슷한 콘텐츠 만들기: 인기 게시물이 왜 잘 됐는지(평소 대비 몇 배, 유형, 첫 줄 방식, 시간대, 행동 유도) 분석하고 우리 가게용 촬영 순서·캡션 초안·해시태그를 만듭니다. TOP 10과 주간 리포트에서 들어갑니다 |
| `/benchmarks?c=업종` | 업종별 잘된 계정: 운영자가 고른 계정들의 공통 패턴(빈도, 유형, 시간대, 첫 줄 방식, 해시태그, 행동 유도)과 내 가게 비교, 이번 주 전략·게시 계획 |
| `/settings` | 경쟁 가게 등록·삭제(최대 3곳), 업종 선택, 재연결, 연결 해제 및 데이터 삭제 |
| `/privacy`, `/data-deletion` | Meta 심사에 필요한 개인정보처리방침 초안, 데이터 삭제 안내 |

## 비슷한 콘텐츠 만들기와 베끼기 방지

경쟁 가게 게시물의 **패턴만** 가져오고 사진·문장은 새로 만들도록 설계했습니다.

- AI에게 원문 표현·상호·고유 메뉴·동네 이름을 쓰지 말고, 혜택·가격은 `[혜택]` 같은 빈칸으로 남기라고 지시합니다.
- 결과 캡션을 원문과 비교해(해시태그·이모지·공백 제외) **10글자 이상 그대로 겹치거나 3글자 묶음의 35% 이상이 겹치면** 다시 요청하고, 그래도 비슷하면 기본 캡션으로 바꿉니다 (`src/lib/inspire/similarity.ts`).
- AI 호출은 사장님이 버튼을 눌렀을 때만 합니다. 키가 없거나 목업 모드면 규칙 기반 분석을 씁니다.

## 업종별 잘된 계정 (추천 계정)

공식 API로는 "업종별 인기 계정"을 검색할 수 없어서 **운영자가 직접 고른 목록**을 씁니다.

1. `supabase/migrations/0002_benchmarks.sql`을 실행합니다.
2. Supabase 테이블 편집기나 SQL로 `benchmarks`에 업종별 계정을 넣습니다. 비즈니스·크리에이터 계정만 수집됩니다.
   ```sql
   insert into benchmarks (category, username, note) values ('cafe', '인스타_아이디', '추천 이유');
   ```
   빼고 싶으면 `active = false`로 바꿉니다. 처음 쓸 목록(카페 16·네일 13·뷰티 16)은 `supabase/migrations/0003_benchmark_seed.sql`을 실행하면 들어갑니다.
3. 매일 수집 크론이 Business Discovery로 공개 지표를 모읍니다. 토큰은 `BENCHMARK_COLLECTOR_ACCOUNT_ID` 계정(비우면 첫 연결 계정) 것을 씁니다.
4. 화면의 "게시물이 잘 터진 계정"은 팔로워 수가 아니라 게시물 반응(좋아요+댓글)으로 줄을 세웁니다. 최근 30일 가장 잘 된 게시물의 반응 순이고, 그 계정 평소(중앙값)의 3배 이상 반응을 받은 게시물을 "터진 게시물"로 셉니다.
5. 전략은 사장님이 버튼을 누를 때 만들어 주 1회 저장합니다(AI 비용 절약).

체험 모드의 추천 계정은 `example_cafe_1` 같은 **가상 계정**이고, 화면에도 가상이라고 표시합니다.

## 실제 연동으로 돌리기

### 1. Supabase

1. 프로젝트를 만들고 `supabase/migrations/`의 SQL 파일을 번호 순서대로 SQL 편집기에서 실행합니다.
2. `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`를 환경 변수에 넣습니다.
   모든 테이블은 RLS가 켜져 있고 정책이 없어서, 서버의 service_role 키로만 읽고 쓸 수 있습니다.

### 2. Meta 앱 (사업자등록 전, 테스터 계정 기준)

1. [Meta for Developers](https://developers.facebook.com/)에서 앱을 만들고 **Facebook 로그인** 제품을 추가합니다.
2. 유효한 OAuth 리디렉션 URI에 `{APP_URL}/api/auth/facebook/callback`을 넣습니다.
3. 데이터 삭제 콜백 URL에 `{APP_URL}/api/auth/facebook/data-deletion`을 넣습니다.
4. 앱 역할 → 테스터에 베타 사장님들의 Facebook 계정을 추가합니다. 심사(고급 액세스) 전에는 이 계정만 로그인할 수 있습니다.
5. 각 테스터의 인스타 계정은 **비즈니스 또는 크리에이터 계정**이고 **Facebook 페이지와 연결**돼 있어야 합니다.
6. 요청 권한: `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`.

### 3. 환경 변수

`.env.example`을 참고해 채우고 `MOCK_MODE=false`로 바꿉니다.

| 변수 | 설명 |
|---|---|
| `APP_URL` | 배포 주소 |
| `SESSION_SECRET` | 로그인 쿠키 서명용 임의 문자열(32자 이상) |
| `TOKEN_ENCRYPTION_KEY` | 인스타 토큰 암호화 키, `openssl rand -base64 32` |
| `META_APP_ID`, `META_APP_SECRET` | Meta 앱 정보 |
| `META_GRAPH_VERSION` | 기본 `v26.0` |
| `ANTHROPIC_API_KEY` | AI 제안용. 비워 두면 규칙 기반 제안을 씁니다 |
| `ANTHROPIC_MODEL` | 기본 `claude-sonnet-5-5` (기획안의 주간 제안 모델) |
| `CRON_SECRET` | Vercel Cron 호출 보호용 |

### 4. Vercel 배포와 매일 수집

`vercel.json`에 크론 두 개가 들어 있습니다.

- `/api/cron/collect` — 매일 03:00(KST): 계정별로 경쟁 가게 Business Discovery + 내 프로필·게시물 인사이트 저장
- `/api/cron/weekly-report` — 매주 월요일 07:00(KST): 지난주 리포트와 AI 제안 생성 → 8시 전에 첫 화면에 표시

크론이 한 번 빠져도 첫 화면을 열 때 지난주 리포트가 없으면 그 자리에서 만듭니다.

## 개발

```bash
npm test        # 단위 테스트 (vitest)
npm run lint    # 타입 검사
npm run build
```

### 구조

```
src/lib/
  instagram/graph.ts   Business Discovery, 내 프로필·게시물·인사이트
  instagram/oauth.ts   Facebook 로그인, 장기 토큰 교환, 연결된 IG 계정 찾기
  analytics.ts         빈도·TOP 10·해시태그·유형·팔로워 증감 계산 (순수 함수)
  ai/                  Claude 제안(구조화 출력) + 규칙 기반 대체 제안
  report.ts            주간 리포트 생성·보관
  collect.ts           경쟁 가게 등록, 매일 수집
  store/               저장소 인터페이스 — mock(메모리) / supabase
  mock/generate.ts     목업 데이터 생성기 (아이디마다 항상 같은 데이터)
```

## 아직 안 한 것 (다음 단계)

- 결제(토스페이먼츠 정기결제)와 무료/스타터 요금제 구분 — 사업자등록 후
- Meta 비즈니스 인증·앱 심사 — 사업자등록 후
- 2단계 기능: 요일·시간대 분석, 급상승 알림, 해시태그 모니터링, 팔로워 인구 통계, 댓글 모아보기
- 한 Facebook 계정에 인스타 비즈니스 계정이 여러 개면 지금은 첫 번째만 연결합니다
- Business Discovery의 `view_count` 필드는 거절되면 빼고 다시 요청합니다. 테스터 계정으로 실제 응답 필드를 확인해야 합니다
