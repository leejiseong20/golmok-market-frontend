import { useEffect, useMemo, useRef, useState } from "react";
import { fetchPushPublicKey, savePushSubscription } from "../api/pushApi.js";
import { detectPushSupport, dismissPushPrompt, enablePush, isPushPromptDismissed, shouldOfferPush } from "../push.js";
import { toast } from "../toast.js";
import styles from "./PushPrompt.module.css";

const api = { fetchPublicKey: () => fetchPushPublicKey(), save: savePushSubscription };

/**
 * 채팅 목록 위의 "알림 켜기" 한 줄.
 *
 * 알림은 브라우저 규칙상 처음부터 켜 둘 수 없다(사용자가 버튼을 눌러야 권한을 물을 수 있다).
 * 설정 화면까지 찾아가지 않아도 되게, 알림이 가장 쓸모 있는 채팅 화면에서 한 번 권한다.
 * 보이는 조건: 이 기기에서 지금 계정으로 받고 있지 않음 · 구독할 수 있는 곳 · 권한이 차단되지 않음 · 닫은 적 없음.
 * "괜찮아요"를 누르면 이 기기에서는 다시 권하지 않는다(설정에서는 언제든 켤 수 있다).
 */
export default function PushPrompt() {
  const support = useMemo(() => detectPushSupport(), []);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    if (support !== "supported" || isPushPromptDismissed()) return undefined;
    if (globalThis.Notification?.permission === "denied") return undefined;
    let alive = true;
    shouldOfferPush({ container: navigator.serviceWorker, api })
      .then((offer) => { if (alive) setVisible(offer); })
      .catch(() => { /* 권하지 못할 뿐이다. 설정에서 켤 수 있다. */ });
    return () => { alive = false; };
  }, [support]);

  async function handleEnable() {
    if (pending.current) return;
    pending.current = true; setBusy(true);
    try {
      // 권한 요청은 누른 그 처리 안에서 바로 해야 한다(사파리). 그래서 await 전에 다른 일을 하지 않는다.
      const result = await enablePush({ container: navigator.serviceWorker, notification: Notification, api });
      if (result.ok) {
        setVisible(false);
        toast.success("이제 앱을 닫아도 채팅·거래 알림을 받아요.");
      } else if (result.reason === "denied") {
        setVisible(false);
        toast.show("알림이 차단돼 있어요. 기기 설정에서 골목마켓 알림을 허용하면 받을 수 있어요.");
      } else if (result.reason === "disabled" || result.reason === "no-worker") {
        setVisible(false);
      }
      // dismissed(권한 창을 그냥 닫음)는 그대로 둔다 — 다시 누를 수 있다.
    } catch (error) {
      toast.error(error.message || "알림을 켜지 못했어요.");
    } finally {
      pending.current = false; setBusy(false);
    }
  }

  function handleDismiss() {
    dismissPushPrompt();
    setVisible(false);
  }

  if (!visible) return null;
  return <section className={styles.prompt} aria-label="채팅 알림 켜기">
    <div className={styles.text}>
      <strong>채팅 알림 받기</strong>
      <span id="push-prompt-note">앱을 닫아도 새 메시지와 거래 소식을 알려 드려요.</span>
    </div>
    <div className={styles.actions}>
      <button className="btn btn-ghost btn-sm" onClick={handleDismiss} disabled={busy}>괜찮아요</button>
      <button className="btn btn-primary btn-sm" onClick={handleEnable} disabled={busy}
        aria-describedby="push-prompt-note">{busy ? "켜는 중…" : "켜기"}</button>
    </div>
  </section>;
}
