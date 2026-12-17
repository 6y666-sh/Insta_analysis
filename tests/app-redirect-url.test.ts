import { afterEach, describe, expect, it, vi } from "vitest";
import { appRedirectUrl } from "@/lib/config";

describe("appRedirectUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("APP_URL이 있으면 서버 안쪽 주소(localhost) 대신 APP_URL로 보내요", () => {
    vi.stubEnv("APP_URL", "https://app.150-109-238-40.sslip.io/");
    const url = appRedirectUrl("/pricing?ok=1", "https://localhost:3000/api/auth/facebook/callback?code=x");
    expect(url.toString()).toBe("https://app.150-109-238-40.sslip.io/pricing?ok=1");
  });

  it("APP_URL이 없으면 요청 주소 기준", () => {
    vi.stubEnv("APP_URL", "");
    expect(appRedirectUrl("/", "http://localhost:3000/api/x").toString()).toBe("http://localhost:3000/");
  });
});
