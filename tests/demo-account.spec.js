import { test, expect } from "@playwright/test";

/**
 * 공개 데모 계정(내 정보의 demo: true). 백엔드 없이 돈다(API 를 흉내 낸다).
 *
 * 보는 것: 설정 맨 위에 이유를 한 번 알리고, 비밀번호 변경·회원 탈퇴·동네 삭제·대표 변경 버튼을 미리 막는다.
 * 동네 인증(추가)은 열어 둔다 — 막았더니 동네가 없는 데모 계정은 상품을 올릴 수 없었다.
 * 마이페이지의 프로필 수정도 막는다. 막힌 버튼을 눌러도 서버에 요청이 가지 않는다.
 * 일반 계정은 그대로다. 서버가 실제로 403 을 주는지는 백엔드 DemoAccountApiTest 가 맡는다.
 */

const ME = 4;

const TWO_REGIONS = [
  { id: 1, name: "역삼동", isPrimary: true, verifyCount: 1 },
  { id: 2, name: "서교동", isPrimary: false, verifyCount: 1 },
];

async function mockApi(page, { demo, regions = TWO_REGIONS }) {
  const writes = [];
  await page.routeWebSocket(/\/api\/ws/, () => { /* 연결만 받아 둔다 */ });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (request.method() !== "GET") writes.push(`${request.method()} ${url.pathname}`);
    if (url.pathname === "/api/users/me" && request.method() === "GET") {
      return reply({
        id: ME, nickname: "골목이웃", profileImageUrl: null, mannerTemp: 36.5, admin: false, demo,
        regions,
      });
    }
    if (url.pathname === "/api/users/me/regions" && request.method() === "POST") {
      return reply([{ id: 1, name: "역삼동", isPrimary: true, verifyCount: 1 }]);
    }
    if (url.pathname === "/api/users/me/favorites") return reply({ content: [], nextCursor: null, hasNext: false });
    if (url.pathname === "/api/push/public-key") return reply({ enabled: false, publicKey: null });
    if (url.pathname === "/api/chat-rooms/unread-count") return reply({ count: 0 });
    if (url.pathname === "/api/notifications/unread-count") return reply({ count: 0 });
    if (url.pathname === "/api/categories") return reply([]);
    return reply({ code: "RESOURCE_NOT_FOUND", message: "없음" }, 404);
  });
  await page.addInitScript((user) => {
    localStorage.setItem("golmok.session", JSON.stringify({ accessToken: "test-access", refreshToken: "test-refresh", user }));
  }, { id: ME, nickname: "골목이웃" });
  return writes;
}

test("데모 계정은 설정에서 이유를 알리고 비밀번호·탈퇴·내 동네 버튼을 막는다", async ({ page }) => {
  const writes = await mockApi(page, { demo: true });
  await page.goto("/settings");

  const note = page.getByRole("region", { name: "데모 계정 안내" });
  await expect(note).toContainText("직접 가입하면 모두 써 볼 수 있어요");

  const password = page.getByRole("button", { name: "비밀번호 변경" });
  const withdraw = page.getByRole("button", { name: "회원 탈퇴" });
  await expect(password).toBeDisabled();
  await expect(withdraw).toBeDisabled();
  // 막힌 이유를 버튼 설명으로도 읽어 준다(화면 낭독기).
  await expect(password).toHaveAccessibleDescription(/비밀번호 변경·회원 탈퇴·프로필·동네 삭제는 할 수 없어요/);

  const regions = page.getByRole("region", { name: "내 동네" });
  await expect(regions.getByText("역삼동")).toBeVisible();
  await expect(regions.getByRole("button", { name: "대표로" })).toBeDisabled();
  for (const remove of await regions.getByRole("button", { name: "삭제" }).all()) {
    await expect(remove).toBeDisabled();
  }
  await expect(regions.getByText("데모 계정은 동네를 지우거나 대표를 바꿀 수 없어요.")).toBeVisible();

  await password.click({ force: true });
  await expect(page.getByRole("dialog", { name: "비밀번호 변경" })).toHaveCount(0);

  await page.goto("/my");
  await expect(page.getByRole("button", { name: "프로필 수정" })).toBeDisabled();
  expect(writes).toEqual([]);
});

test("일반 계정은 안내 없이 계정 버튼을 그대로 쓸 수 있다", async ({ page }) => {
  await mockApi(page, { demo: false });
  await page.goto("/settings");

  await expect(page.getByRole("region", { name: "내 동네" }).getByText("역삼동")).toBeVisible();
  await expect(page.getByRole("region", { name: "데모 계정 안내" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "비밀번호 변경" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "회원 탈퇴" })).toBeEnabled();
  await expect(page.getByRole("region", { name: "내 동네" }).getByRole("button", { name: "대표로" })).toBeEnabled();

  await page.goto("/my");
  await expect(page.getByRole("button", { name: "프로필 수정" })).toBeEnabled();
});

test("동네가 없는 데모 계정도 현재 위치로 동네를 인증할 수 있다", async ({ page, context }) => {
  // 데모 보호에서 인증까지 막았더니 상품 등록 창에서 "먼저 동네를 인증해 주세요" → 403 으로 막다른 길이 됐다.
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 37.5006, longitude: 127.0366 });
  const writes = await mockApi(page, { demo: true, regions: [] });
  await page.goto("/settings");

  const regions = page.getByRole("region", { name: "내 동네" });
  const verify = regions.getByRole("button", { name: "현재 위치로 동네 인증" });
  await expect(verify).toBeEnabled();
  await verify.click();
  await expect(regions.getByText("역삼동")).toBeVisible();
  expect(writes).toEqual(["POST /api/users/me/regions"]);
});
