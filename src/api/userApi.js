import { client } from "./client.js";

export const fetchMe = (signal) => client.request("/users/me", { signal });
export const fetchProfile = (id, signal) => client.request(`/users/${encodeURIComponent(id)}`, { signal });

export function fetchMyFavorites({ cursor, signal } = {}) {
  const query = new URLSearchParams({ size: 20 });
  if (cursor) query.set("cursor", cursor);
  return client.request(`/users/me/favorites?${query}`, { signal });
}

// 세 API 모두 갱신된 내 동네 목록 전체를 돌려준다. 대표 이동처럼 여러 행이 한 번에 바뀌기 때문이다.
export const verifyMyRegion = (lat, lng) =>
  client.request("/users/me/regions", { method: "POST", body: { lat, lng } });
export const deleteMyRegion = (regionId) =>
  client.request(`/users/me/regions/${encodeURIComponent(regionId)}`, { method: "DELETE" });
export const markPrimaryRegion = (regionId) =>
  client.request(`/users/me/regions/${encodeURIComponent(regionId)}/primary`, { method: "PATCH" });

/** 닉네임과 사진을 항상 함께 보낸다. profileImageUrl 이 null 이면 사진을 지운다. 응답은 갱신된 내 정보다. */
export const updateMyProfile = ({ nickname, profileImageUrl }) =>
  client.request("/users/me", { method: "PATCH", body: { nickname, profileImageUrl } });

/**
 * 비밀번호 변경. 성공(204)하면 서버가 이 기기를 포함한 모든 기기의 로그인을 푼다 — 화면이 세션을 지우고 다시 로그인시킨다.
 * 현재 비밀번호를 연속으로 틀리면 로그인과 같이 잠긴다(429 TOO_MANY_LOGIN_ATTEMPTS).
 */
export const changeMyPassword = ({ currentPassword, newPassword }) =>
  client.request("/users/me/password", { method: "PATCH", body: { currentPassword, newPassword } });

/** 회원 탈퇴. 비밀번호를 다시 받는다. 성공(204)하면 화면이 세션을 지운다. */
export const withdrawMe = (password) => client.request("/users/me", { method: "DELETE", body: { password } });
