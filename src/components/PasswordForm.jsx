import { useEffect, useId, useRef, useState } from "react";
import { changeMyPassword } from "../api/userApi.js";
import Modal from "./Modal.jsx";
import styles from "./PasswordForm.module.css";

/** 서버 오류 코드 → 오류를 붙일 입력칸. 나머지(잠김 429 등)는 아래에 서버 문구 그대로 보인다. */
const FIELD_BY_CODE = { PASSWORD_MISMATCH: "current", SAME_PASSWORD: "next" };
/** 서버 입력 오류의 필드 이름 → 입력칸. */
const FIELD_BY_NAME = { currentPassword: "current", newPassword: "next" };

/**
 * 비밀번호 변경 창. 성공하면 서버가 모든 기기의 로그인을 풀므로, 이 기기도 다시 로그인해야 한다(onChanged).
 *
 * 새 비밀번호를 두 번 받는다. 비밀번호 칸은 입력이 보이지 않아 오타를 알아챌 수 없고, 틀린 채로 바뀌면
 * 바로 로그아웃돼 다시 들어올 방법이 없다(비밀번호 재설정 기능이 없다).
 * 규칙(8~64자, 영문·숫자·특수문자)은 서버가 검사하고 그 문구를 칸 옆에 그대로 보인다(서버 규칙을 두 군데 두지 않는다).
 * 오류는 입력칸 옆에 붙이고, 이름(라벨)과 안내·오류는 분리해 aria-describedby 로 잇는다(등록 폼과 같은 규칙).
 */
export default function PasswordForm({ onClose, onChanged }) {
  const id = useId();
  const [values, setValues] = useState({ current: "", next: "", confirm: "" });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  function update(name, value) {
    setValues((old) => ({ ...old, [name]: value }));
    setFieldErrors((old) => ({ ...old, [name]: "" }));
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    if (values.next !== values.confirm) {
      setFieldErrors({ confirm: "새 비밀번호가 서로 달라요. 다시 확인해 주세요." });
      return;
    }
    pending.current = true; setBusy(true); setError(""); setFieldErrors({});
    try {
      await changeMyPassword({ currentPassword: values.current, newPassword: values.next });
      if (alive.current) onChanged();
    } catch (e) {
      if (!alive.current) return;
      const byCode = FIELD_BY_CODE[e.code];
      const byName = (e.errors ?? []).filter((item) => FIELD_BY_NAME[item.field]);
      if (byCode) setFieldErrors({ [byCode]: e.message });
      else if (byName.length) setFieldErrors(Object.fromEntries(byName.map((item) => [FIELD_BY_NAME[item.field], item.message])));
      else setError(e.message);
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }

  const ready = values.current && values.next && values.confirm;
  const field = (name, label, autoComplete, hint) => {
    const hintId = hint ? `${id}-${name}-hint` : null;
    const errorId = fieldErrors[name] ? `${id}-${name}-error` : null;
    const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
    return <div className={styles.field}>
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <input id={`${id}-${name}`} type="password" autoComplete={autoComplete} value={values[name]} disabled={busy}
        aria-invalid={fieldErrors[name] ? "true" : undefined} aria-describedby={describedBy}
        onChange={(event) => update(name, event.target.value)} />
      {hint && <span id={hintId} className={styles.hint}>{hint}</span>}
      {fieldErrors[name] && <span id={errorId} className={styles.fieldError} role="alert">{fieldErrors[name]}</span>}
    </div>;
  };

  return <Modal title="비밀번호 변경" busy={busy} onClose={onClose}>
    <form className={styles.form} onSubmit={submit}>
      <p className={styles.lead}>바꾸면 이 기기를 포함한 모든 기기에서 로그아웃돼요. 새 비밀번호로 다시 로그인해 주세요.</p>
      {field("current", "현재 비밀번호", "current-password")}
      {field("next", "새 비밀번호", "new-password", "8~64자, 영문·숫자·특수문자를 모두 넣어 주세요.")}
      {field("confirm", "새 비밀번호 확인", "new-password")}

      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>취소</button>
        <button className={styles.primary} disabled={busy || !ready}>{busy ? "바꾸는 중…" : "비밀번호 바꾸기"}</button>
      </div>
    </form>
  </Modal>;
}
