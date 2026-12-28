# Next.js 앱을 서버에서 돌리기 위한 이미지
# 환경변수(비밀 값)는 이미지에 넣지 않고, 서버의 .env 파일을 docker-compose가 실행할 때 넘겨줘요.
FROM node:22-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# 의존성 먼저 설치 (package*.json이 안 바뀌면 캐시 재사용)
COPY package.json package-lock.json ./
RUN npm ci

# 소스 복사 후 빌드
COPY . .
RUN npm run build

ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

EXPOSE 3000
# npm 을 거치지 않고 바로 실행해요. npm 으로 띄우면 재배포로 끌 때마다 "npm error … SIGTERM" 이 찍혀 장애로 잘못 잡혀요.
CMD ["node", "node_modules/next/dist/bin/next", "start"]
