import { useState } from "react";
import { motion } from "motion/react";
import { auth } from "./api";
import { errorMessage } from "./apiError";
import { validateAuthForm } from "./authValidation";
import { Legal } from "./Legal";

export function Auth({ onDone }: { onDone: (u: import("./api").User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [legal, setLegal] = useState<null | "privacy" | "terms" | "data">(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [accept, setAccept] = useState({ terms: false, privacy: false, data: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const normalizedEmail = email.trim();
    const problem = validateAuthForm(mode, {
      email: normalizedEmail, password,
      accept_terms: accept.terms,
      accept_privacy: accept.privacy,
      accept_data: accept.data,
    });
    if (problem) {
      setErr(problem);
      return;
    }
    setBusy(true);
    try {
      const u = mode === "login"
        ? await auth.login({ email: normalizedEmail, password })
        : await auth.register({ email: normalizedEmail, password, name, company, accept_terms: accept.terms, accept_privacy: accept.privacy, accept_data: accept.data });
      onDone(u);
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  }

  async function testProfile() {
    setErr(""); setBusy(true);
    try { onDone(await auth.testProfile()); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  }

  if (legal) return <Legal kind={legal} onClose={() => setLegal(null)} />;

  return (
    <motion.div className="page" style={{ display: "grid", placeItems: "center" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="container" style={{ maxWidth: 420 }}>
        <div className="card">
          <h1>Ripple</h1>
          <p className="muted" style={{ marginTop: "var(--s2)", fontSize: 13 }}>Sign in or create an account to use the supply chain simulator.</p>

          <div className="seg" style={{ margin: "var(--s4) 0", width: "100%" }}>
            <button type="button" className="btn" style={{ flex: 1, background: mode === "login" ? "var(--accent)" : "transparent", color: mode === "login" ? "#fff" : "var(--text-muted)" }} onClick={() => { setMode("login"); setErr(""); }}>Log in</button>
            <button type="button" className="btn" style={{ flex: 1, background: mode === "register" ? "var(--accent)" : "transparent", color: mode === "register" ? "#fff" : "var(--text-muted)" }} onClick={() => { setMode("register"); setErr(""); }}>Create account</button>
          </div>

          <form onSubmit={submit} className="stack" noValidate>
            {mode === "register" && <>
              <label className="field"><span>Name</span><input className="input" value={name} onChange={e => setName(e.target.value)} /></label>
              <label className="field"><span>Company</span><input className="input" value={company} onChange={e => setCompany(e.target.value)} /></label>
            </>}
            <label className="field"><span>Email</span><input className="input" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
            <label className="field"><span>Password</span><input className="input" type="password" required minLength={mode === "register" ? 8 : 1} value={password} onChange={e => setPassword(e.target.value)} /></label>

            {mode === "register" && <div className="stack" style={{ gap: "var(--s2)", fontSize: 12 }}>
              <label><input type="checkbox" checked={accept.terms} onChange={e => setAccept({ ...accept, terms: e.target.checked })} /> I accept the <button type="button" className="subtle" style={{ textDecoration: "underline" }} onClick={() => setLegal("terms")}>Terms of Use</button></label>
              <label><input type="checkbox" checked={accept.privacy} onChange={e => setAccept({ ...accept, privacy: e.target.checked })} /> I accept the <button type="button" className="subtle" style={{ textDecoration: "underline" }} onClick={() => setLegal("privacy")}>Privacy Notice</button></label>
              <label><input type="checkbox" checked={accept.data} onChange={e => setAccept({ ...accept, data: e.target.checked })} /> I accept the <button type="button" className="subtle" style={{ textDecoration: "underline" }} onClick={() => setLegal("data")}>Data Collection Notice</button></label>
            </div>}

            {err && <p role="alert" style={{ color: "#ef4444", fontSize: 12 }}>{err}</p>}
            <button className="btn btn-primary" disabled={busy} type="submit">{mode === "login" ? "Log in" : "Create account"}</button>
          </form>

          <button className="btn btn-ghost" style={{ width: "100%", marginTop: "var(--s3)" }} disabled={busy} onClick={testProfile}>Use test profile</button>
          <p className="subtle" style={{ fontSize: 11, marginTop: "var(--s3)" }}>
            <button type="button" onClick={() => setLegal("privacy")} style={{ textDecoration: "underline" }}>Privacy</button> ·{" "}
            <button type="button" onClick={() => setLegal("terms")} style={{ textDecoration: "underline" }}>Terms</button> ·{" "}
            <button type="button" onClick={() => setLegal("data")} style={{ textDecoration: "underline" }}>Data notice</button>
          </p>
        </div>
      </div>
    </motion.div>
  );
}
