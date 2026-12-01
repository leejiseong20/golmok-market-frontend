import { useEffect, useMemo, useRef, useState } from "react";
import { deletePushSubscription, fetchPushPublicKey, savePushSubscription } from "../api/pushApi.js";
import { detectPushSupport, disablePush, enablePush, reconcilePush } from "../push.js";
import { toast } from "../toast.js";
import styles from "./PushToggle.module.css";

const api = { fetchPublicKey: () => fetchPushPublicKey(), save: savePushSubscription, remove: deletePushSubscription };

/**
 * 설정의 "휴대폰 알림" 줄. 켜면 앱을 닫아도 채팅·거래 알림이 온다.
 *
 * 기기 구독과 서버 등록을 함께 확인한다. 이전 계정이나 서버에 저장되지 않은 구독을 켜짐으로 보이지 않는다.
 * 서버에 키가 없으면(enabled=false) 줄 자체를 숨긴다(누를 수 없는 기능을 보여 주지 않는다).
 */
export default function PushToggle() {
  const support = useMemo(() => detectPushSupport(), []);
  const [state, setState] = useState({ loading: support === "supported", enabled: false, subscribed: false });
  const [permission, setPermission] = useState(() => globalThis.Notification?.permission ?? "default");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (support !== "supported") return undefined;
    let alive = true;
    setLoadError("");
    reconcilePush({ container: navigator.serviceWorker, api })
      .then((result) => {
        if (alive) setState({ loading: false, ...result });
      })
      .catch(() => { if (alive) setLoadError("알림 설정을 확인하지 못했어요."); });
    return () => { alive = false; };
  }, [support, retry]);

  async function toggle() {
    if (pending.current) return;
    pending.current = true; setBusy(true);
    try {
      if (state.subscribed) {
        // 직접 끈 것이라 다음 로그인에 되살리지 않고(forget), 채팅 화면의 켜기 안내도 다시 띄우지 않는다.
        await disablePush({ container: navigator.serviceWorker, api, forget: true });
        dismissPushPrompt();
        setState((old) => ({ ...old, subscribed: false }));
        toast.show("이 기기의 알림을 껐어요.");
        return;
      }
      // 권한 요청은 누른 그 처리 안에서 바로 해야 한다(사파리). 그래서 await 전에 다른 일을 하지 않는다.
      const result = await enablePush({ container: navigator.serviceWorker, notification: Notification, api });
      setPermission(Notification.permission);
      if (result.ok) {
        setState((old) => ({ ...old, subscribed: true }));
        toast.success("이제 앱을 닫아도 채팅·거래 알림을 받아요.");
      } else if (result.reason === "no-worker") {
        toast.error("배포된 앱에서만 켤 수 있어요(개발 서버에는 서비스 워커가 없어요).");
      } else if (result.reason === "disabled") {
        setState((old) => ({ ...old, enabled: false }));
      }
      // denied 는 아래 안내 문구가 대신한다. dismissed(창을 그냥 닫음)는 아무것도 하지 않는다.
    } catch (error) {
      toast.error(error.message || "알림 설정을 바꾸지 못했어요.");
    } finally {
      pending.current = false; setBusy(false);
    }
  }

  if (loadError) return <section className={styles.row} aria-label="휴대폰 알림">
    <p role="alert">{loadError}</p>
    <button className="btn btn-outline btn-sm" onClick={() => setRetry((value) => value + 1)}>다시 시도</button>
  </section>;
  if (support === "supported" && !state.loading && !state.enabled) return null;

  let note;
  if (support === "needs-install") {
    note = "아이폰은 Safari 에서 공유 → \"홈 화면에 추가\" 한 앱에서만 알림을 받을 수 있어요.";
  } else if (support === "unsupported") {
    note = "이 브라우저는 알림을 지원하지 않아요.";
  } else if (permission === "denied") {
    note = "알림이 차단돼 있어요. 기기 설정에서 골목마켓 알림을 허용해 주세요.";
  } else {
    note = state.subscribed ? "이 기기로 채팅·거래 알림을 받고 있어요." : "앱을 닫아도 채팅·거래 알림을 받을 수 있어요.";
  }
  const canToggle = support === "supported" && !state.loading && permission !== "denied";

  return <section className={styles.row} aria-label="휴대폰 알림">
    <div className={styles.text}>
      <strong>휴대폰 알림</strong>
      <span id="push-note">{note}</span>
    </div>
    {canToggle && <button className={state.subscribed ? "btn btn-outline btn-sm" : "btn btn-primary btn-sm"}
      onClick={toggle} disabled={busy} aria-pressed={state.subscribed} aria-describedby="push-note">
      {busy ? "처리 중…" : state.subscribed ? "끄기" : "켜기"}</button>}
  </section>;
}
