/** 서버 크론(deploy/cron)은 Authorization: Bearer $CRON_SECRET 헤더를 붙여 호출합니다 */
export function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
}
