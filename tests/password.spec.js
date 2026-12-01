import { test, expect } from "@playwright/test";

/**
 * 설정 → 비밀번호 변경. 백엔드 없이 돈다(API 를 흉내 낸다).
 *
 * 보는 것: 새 비밀번호 확인이 다르면 요청하지 않는다, 현재 비밀번호가 틀리면 그 칸 옆에 서버 문구,
 * 성공하면 이 기기의 세션을 지우고 안내와 함께 로그인 창을 연다(서버가 모든 기기의 로그인을 풀기 때문).
 * 서버가 실제로 토큰을 무효로 만드는지는 백엔드 PasswordChangeApiTest 가 맡는다.
 */

const ME = 8;

async function mockApi(page) {
  const changes = [];
  await page.routeWebSocket(/\/api\/ws/, () => { /* 연결만 받아 둔다 */ });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (url.pathname === "/api/users/me/password" && request.method() === "PATCH") {
      const body = request.postDataJSON();
      changes.push(body);
      if (body.currentPassword !== "Golmok123!") {
        return reply({ status: 400, code: "PASSWORD_MISMATCH", message: "비밀번호가 올바르지 않습니다.", errors: [] }, 400);
      }
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/api/users/me") {
      return reply({ id: ME, nickname: "골목이", profileImageUrl: null, mannerTemp: 36.5, regions: [], admin: false });
    }
    if (url.pathname === "/api/push/public-key") return reply({ enabled: false, publicKey: null });
    if (url.pathname === "/api/chat-rooms/unread-count") return reply({ count: 0 });
    if (url.pathname === "/api/notifications/unread-count") return reply({ count: 0 });
    if (url.pathname === "/api/categories") return reply([]);
    return reply({ code: "RESOURCE_NOT_FOUND", message: "없음" }, 404);
  });
  return changes;
}

test("설정에서 비밀번호를 바꾸면 세션을 지우고 다시 로그인하라고 안내한다", async ({ page }) => {
  const changes = await mockApi(page);
  await page.addInitScript((user) => {
    localStorage.setItem("golmok.session", JSON.stringify({ accessToken: "test-access", refreshToken: "test-refresh", user }));
  }, { id: ME, nickname: "골목이" });

  await page.goto("/settings");
  await page.getByRole("button", { name: "비밀번호 변경" }).click();
  const dialog = page.getByRole("dialog", { name: "비밀번호 변경" });
  const current = dialog.getByLabel("현재 비밀번호", { exact: true });
  const next = dialog.getByLabel("새 비밀번호", { exact: true });
  const confirm = dialog.getByLabel("새 비밀번호 확인", { exact: true });
  const submit = dialog.getByRole("button", { name: "비밀번호 바꾸기" });
  // 이름과 안내가 분리돼 있다(라벨에는 이름만, 규칙은 설명으로 읽힌다).
  await expect(next).toHaveAccessibleDescription(/8~64자/);

  // 1) 새 비밀번호 확인이 다르면 요청하지 않고 확인 칸에 알린다.
  await current.fill("Golmok123!");
  await next.fill("Changed456@");
  await confirm.fill("Changed456#");
  await submit.click();
  await expect(confirm).toHaveAccessibleDescription(/서로 달라요/);
  expect(changes).toEqual([]);

  // 2) 현재 비밀번호가 틀리면 서버 문구를 현재 비밀번호 칸 옆에 붙인다. 세션은 그대로다.
  await confirm.fill("Changed456@");
  await current.fill("Wrong123!");
  await submit.click();
  await expect(current).toHaveAttribute("aria-invalid", "true");
  await expect(current).toHaveAccessibleDescription("비밀번호가 올바르지 않습니다.");
  expect(await page.evaluate(() => localStorage.getItem("golmok.session"))).not.toBeNull();

  // 3) 맞으면 바뀌고, 이 기기의 세션을 지운 뒤 안내와 함께 로그인 창을 연다.
  await current.fill("Golmok123!");
  await submit.click();
  await expect(page.getByText("비밀번호를 바꿨어요. 다시 로그인해 주세요.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "로그인" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("golmok.session"))).toBeNull();
  expect(changes.at(-1)).toEqual({ currentPassword: "Golmok123!", newPassword: "Changed456@" });
});
