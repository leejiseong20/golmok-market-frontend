import { test, expect } from "@playwright/test";

/**
 * 알림 켜기 안내(채팅 화면)와 알림 되살리기. 백엔드 없이 돈다.
 *
 * 개발 서버에는 서비스 워커가 없어 실제로는 구독할 수 없다. 그래서 브라우저 쪽 대역을 넣는다:
 * 서비스 워커 등록(pushManager)과 알림 권한을 흉내 낸다. 실제 푸시 서비스로 구독되는지는 실기기로 확인한다.
 * 여기서 보는 것: 언제 안내가 뜨고 사라지는지, 눌렀을 때 서버에 무엇을 보내는지, 권한 창 없이 되살리는지.
 */

const ME = 8;
// 서버 공개키(P-256 비압축 65바이트, base64url). 단위 테스트와 같은 값이다.
const SERVER_KEY = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e";

/** 브라우저 대역. permission 은 처음 권한 상태, wanted 는 "이 기기에서 이 계정이 예전에 켰다" 기록. */
async function fakePushBrowser(page, { permission = "default", wanted = false } = {}) {
  await page.addInitScript(({ permission, wanted, me, endpoint }) => {
    if (wanted) localStorage.setItem("golmok.push.wanted", JSON.stringify([String(me)]));
    window.__permission = permission;
    window.__permissionAsked = 0;
    let current = null;
    const pushManager = {
      getSubscription: async () => current,
      subscribe: async ({ applicationServerKey }) => {
        current = {
          endpoint,
          options: { applicationServerKey: applicationServerKey.buffer },
          toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: "p", auth: "a" } }),
          unsubscribe: async () => { current = null; return true; },
        };
        return current;
      },
    };
    Object.defineProperty(navigator.serviceWorker, "getRegistration", { configurable: true, value: async () => ({ pushManager }) });
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => window.__permission });
    Notification.requestPermission = async () => { window.__permissionAsked += 1; window.__permission = "granted"; return "granted"; };
  }, { permission, wanted, me: ME, endpoint: ENDPOINT });
}

async function mockRest(page) {
  const saved = [];
  await page.routeWebSocket(/\/api\/ws/, () => { /* 연결만 받아 둔다. 이 테스트는 실시간 이벤트를 보지 않는다. */ });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (url.pathname === "/api/push/public-key") return reply({ enabled: true, publicKey: SERVER_KEY });
    if (url.pathname === "/api/push/subscriptions" && request.method() === "POST") {
      saved.push(request.postDataJSON());
      return route.fulfill({ status: 201 });
    }
    if (url.pathname === "/api/chat-rooms") return reply({ content: [], nextCursor: null, hasNext: false });
    if (url.pathname === "/api/chat-rooms/unread-count") return reply({ count: 0 });
    if (url.pathname === "/api/notifications/unread-count") return reply({ count: 0 });
    if (url.pathname === "/api/categories") return reply([]);
    return reply({ code: "RESOURCE_NOT_FOUND", message: "없음" }, 404);
  });
  return saved;
}

async function signIn(page) {
  await page.addInitScript((user) => {
    localStorage.setItem("golmok.session", JSON.stringify({ accessToken: "test-access", refreshToken: "test-refresh", user }));
  }, { id: ME, nickname: "골목이" });
}

test("채팅 화면에서 알림 켜기를 권하고, 누르면 구독을 서버에 저장한 뒤 사라진다", async ({ page }) => {
  await fakePushBrowser(page);
  const saved = await mockRest(page);
  await signIn(page);

  await page.goto("/chat");
  const prompt = page.getByRole("region", { name: "채팅 알림 켜기" });
  await expect(prompt).toBeVisible();

  await prompt.getByRole("button", { name: "켜기" }).click();
  await expect(prompt).toBeHidden();
  await expect(page.getByText("이제 앱을 닫아도 채팅·거래 알림을 받아요.")).toBeVisible();
  expect(saved).toEqual([{ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } }]);
  expect(await page.evaluate(() => window.__permissionAsked)).toBe(1);
});

test("괜찮아요를 누르면 이 기기에서는 다시 권하지 않는다", async ({ page }) => {
  await fakePushBrowser(page);
  const saved = await mockRest(page);
  await signIn(page);

  await page.goto("/chat");
  const prompt = page.getByRole("region", { name: "채팅 알림 켜기" });
  await prompt.getByRole("button", { name: "괜찮아요" }).click();
  await expect(prompt).toBeHidden();

  await page.reload();
  await expect(page.getByRole("heading", { name: "채팅" })).toBeVisible();
  await expect(page.getByRole("region", { name: "채팅 알림 켜기" })).toHaveCount(0);
  expect(saved).toEqual([]);
});

test("이 기기에서 켰던 계정은 권한 창 없이 알림을 되살리고, 안내를 띄우지 않는다", async ({ page }) => {
  // 서버 이전·로그아웃 등으로 구독이 풀렸지만 권한은 이미 허용인 기기.
  await fakePushBrowser(page, { permission: "granted", wanted: true });
  const saved = await mockRest(page);
  await signIn(page);

  await page.goto("/chat");
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0].endpoint).toBe(ENDPOINT);
  expect(await page.evaluate(() => window.__permissionAsked)).toBe(0);
  await expect(page.getByRole("heading", { name: "채팅" })).toBeVisible();
  await expect(page.getByRole("region", { name: "채팅 알림 켜기" })).toHaveCount(0);
});
