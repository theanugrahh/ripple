import { useState } from "react";
import { motion } from "motion/react";
import { auth, type User } from "./api";
import { Legal } from "./Legal";

export function Profile({ user, onUpdate, onLogout }: { user: User; onUpdate: (u: User) => void; onLogout: () => void }) {
  const [name, setName] = useState(user.name);
  const [company, setCompany] = useState(user.company);
  const [legal, setLegal] = useState<null | "privacy" | "terms" | "data">(null);
  const [msg, setMsg] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try { onUpdate(await auth.updateProfile({ name, company })); setMsg("Saved"); } catch (e) { setMsg(String(e)); }
  }

  if (legal) return <Legal kind={legal} onClose={() => setLegal(null)} />;

  return (
    <motion.div className="page" variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.06 } } }} initial="hidden" animate="visible">
      <div className="container" style={{ maxWidth: 640 }}>
        <div className="card">
          <h1>Profile</h1>
          <p className="muted" style={{ fontSize: 13, marginTop: "var(--s2)" }}>{user.email} · {user.role}</p>
          <form onSubmit={save} className="stack" style={{ marginTop: "var(--s4)" }}>
            <label className="field"><span>Name</span><input className="input" value={name} onChange={e => setName(e.target.value)} /></label>
            <label className="field"><span>Company</span><input className="input" value={company} onChange={e => setCompany(e.target.value)} /></label>
            <div className="row"><button className="btn btn-primary" type="submit">Save</button><button className="btn btn-danger" type="button" onClick={onLogout}>Log out</button></div>
            {msg && <p className="subtle" style={{ fontSize: 12 }}>{msg}</p>}
          </form>
          <p className="subtle" style={{ fontSize: 11, marginTop: "var(--s4)" }}>
            <button type="button" onClick={() => setLegal("privacy")} style={{ textDecoration: "underline" }}>Privacy Notice</button> ·{" "}
            <button type="button" onClick={() => setLegal("terms")} style={{ textDecoration: "underline" }}>Terms of Use</button> ·{" "}
            <button type="button" onClick={() => setLegal("data")} style={{ textDecoration: "underline" }}>Data Collection Notice</button>
          </p>
        </div>
      </div>
    </motion.div>
  );
}
