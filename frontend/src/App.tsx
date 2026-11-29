import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { api, auth, type CriticalItem, type DisruptionType, type Network, type RecoveryPlan, type RecoverAll, type RNode, type SimulationRun, type User } from "./api";
import { Auth } from "./Auth";
import { Profile } from "./Profile";
import { RouteNotice } from "./RouteNotice";
import { Splash } from "./Splash";
import Overview from "./sections/OverviewSection";
import { toFlow } from "./networkFlow";
import { motionTokens, springs } from "./motion-tokens";
import { entryViewForLocation, showApp, showLogin, type EntryView } from "./entry";

const Network = lazy(() => import("./sections/NetworkSection"));
const Simulate = lazy(() => import("./sections/SimulateSection"));
const Recovery = lazy(() => import("./sections/RecoverySection"));
const Insights = lazy(() => import("./sections/InsightsSection"));
const Report = lazy(() => import("./sections/ReportSection"));

type Section = "Overview" | "Network" | "Simulate" | "Recovery" | "Insights" | "Report" | "Profile";
const SECTIONS: Section[] = ["Overview", "Network", "Simulate", "Recovery", "Insights", "Report"];

function targetsFor(net: Network | null, type: DisruptionType): string[] {
  if (!net) return [];
  if (type === "route_blockage") return net.routes.map(r => r.id);
  if (type === "supplier_shutdown") return net.nodes.filter(n => n.type === "supplier").map(n => n.id);
  if (type === "factory_breakdown") return net.nodes.filter(n => n.type === "plant").map(n => n.id);
  if (type === "demand_surge") return net.nodes.filter(n => n.type === "demand").map(n => n.id);
  return net.nodes.map(n => n.id);
}

export default function App() {
  const reduce = useReducedMotion();
  const [section, setSection] = useState<Section>("Overview");
  const [net, setNet] = useState<Network | null>(null);
  const [metrics, setMetrics] = useState<SimulationRun["normal"] | null>(null);
  const [run, setRun] = useState<SimulationRun | null>(null);
  const [recovery, setRecovery] = useState<RecoveryPlan | null>(null);
  const [recoveryAll, setRecoveryAll] = useState<RecoverAll | null>(null);
  const [critical, setCritical] = useState<CriticalItem[]>([]);
  const [selected, setSelected] = useState<RNode | null>(null);
  const [dType, setDType] = useState<DisruptionType>("supplier_shutdown");
  const [target, setTarget] = useState("chipco");
  const [severity, setSeverity] = useState(100);
  const [strategy, setStrategy] = useState("maximum_fulfilment");
  const [err, setErr] = useState("");
  const [progress, setProgress] = useState("");
  const [me, setMe] = useState<User | null>(null);
  const [entry, setEntry] = useState<EntryView>(() => entryViewForLocation(window.location.pathname));
  const pending = useRef(0);
  const session = useRef(0);

  useEffect(() => {
    if (!me) return;
    let active = true;
    api.demo().then(v => { if (active) setNet(v); }).catch(e => { if (active) setErr(String(e)); });
    return () => { active = false; };
  }, [me]);
  useEffect(() => {
    if (!me) return;
    let active = true;
    api.metrics().then(v => { if (active) setMetrics(v); }).catch(e => { if (active) setErr(String(e)); });
    return () => { active = false; };
  }, [me]);
  useEffect(() => {
    if (!me || section !== "Insights") return;
    let active = true;
    api.criticality().then(v => { if (active) setCritical(v); }).catch(e => { if (active) setErr(String(e)); });
    return () => { active = false; };
  }, [section, me]);

  const runTask = useCallback(async (label: string, task: (isCurrent: () => boolean) => Promise<void>) => {
    const generation = session.current;
    const isCurrent = () => generation === session.current;
    pending.current += 1;
    setProgress(label);
    setErr("");
    try { await task(isCurrent); }
    catch (e) { if (isCurrent()) setErr(String(e)); }
    finally {
      if (isCurrent()) {
        pending.current -= 1;
        if (pending.current === 0) setProgress("");
      }
    }
  }, []);
  const goToSection = useCallback((next: Section) => {
    if (next !== "Network") setSelected(null);
    setSection(next);
  }, []);
  const resetSessionState = useCallback(() => {
    session.current += 1;
    pending.current = 0;
    setMe(null);
    setSection("Overview");
    setNet(null);
    setMetrics(null);
    setRun(null);
    setRecovery(null);
    setRecoveryAll(null);
    setCritical([]);
    setSelected(null);
    setErr("");
    setProgress("");
    setEntry("login");
    showLogin();
  }, []);
  const onWoken = useCallback((user: User | null) => {
    setErr("");
    setMe(user);
    if (user) {
      setEntry("app");
      showApp();
    } else {
      setEntry("login");
      showLogin();
    }
  }, []);
  const onAuthenticated = useCallback((user: User) => {
    setErr("");
    setMe(user);
    setEntry("app");
    showApp();
  }, []);

  const affected = useMemo(() => {
    if (!run) return new Set<string>();
    return new Set([...(run.directly_affected ?? []), ...(run.indirectly_affected ?? [])]);
  }, [run]);
  const recoveredRoutes = useMemo(() => new Set(Object.keys(run?.recovered.route_flows ?? {}).filter(k => (run?.recovered.route_flows[k] ?? 0) > 0)), [run]);
  const disruptedRoutes = useMemo(() => {
    const s = new Set((run?.bottlenecks ?? []).filter(b => b !== "UNMET_DEMAND"));
    for (const rid of run?.affected_routes ?? []) s.add(rid);
    if (dType === "route_blockage" && target) s.add(target);
    return s;
  }, [run, dType, target]);
  const flow = useMemo(() => run?.recovered.route_flows ?? run?.disrupted.route_flows ?? {}, [run]);
  const flowNet = useMemo(() => net ? toFlow(net, affected, disruptedRoutes, recoveredRoutes, flow) : { nodes: [], edges: [] }, [net, affected, disruptedRoutes, recoveredRoutes, flow]);

  const targets = useMemo(() => targetsFor(net, dType), [net, dType]);
  const changeDType = useCallback((next: DisruptionType) => {
    setDType(next);
    setTarget(targetsFor(net, next)[0] ?? "");
  }, [net]);

  const disruption = useMemo(() => ({ type: dType, target_id: target, severity }), [dType, target, severity]);
  const doSimulate = useCallback(() => runTask("Simulating disruption…", async (isCurrent) => {
    const result = await api.runSim(disruption);
    if (isCurrent()) { setRun(result); goToSection("Network"); }
  }), [disruption, goToSection, runTask]);
  const doRecover = useCallback(() => runTask("Finding best recovery plan…", async (isCurrent) => {
    const result = await api.recover({ disruption, strategy, priority_penalty: 1.0 });
    if (isCurrent()) { setRecovery(result); goToSection("Recovery"); }
  }), [disruption, goToSection, runTask, strategy]);
  const doRecoverAll = useCallback(() => runTask("Comparing recovery strategies…", async (isCurrent) => {
    const result = await api.recoverAll({ disruption, priority_penalty: 1.0 });
    if (isCurrent()) { setRecoveryAll(result); goToSection("Recovery"); }
  }), [disruption, goToSection, runTask]);

  if (entry === "blocked" || entry === "not-found") return (
    <MotionConfig reducedMotion="user">
      <RouteNotice
        kind={entry}
        pathname={window.location.pathname}
        onHome={() => { setEntry("splash"); showApp(); }}
        onLogin={() => { setEntry("login"); showLogin(); }}
      />
    </MotionConfig>
  );
  if (entry === "splash") return <MotionConfig reducedMotion="user"><Splash onWoken={onWoken} /></MotionConfig>;
  if (entry === "login" || !me) return <MotionConfig reducedMotion="user"><><Auth onDone={onAuthenticated} />{err && <div className="error-banner" role="alert">{err}</div>}</></MotionConfig>;
  const onLogout = async () => {
    try { await auth.logout(); resetSessionState(); }
    catch (e) { setErr(String(e)); }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="app">
      <header className="app-header">
        <div className="brand"><Logo /><span>Ripple<small>Supply chain resilience &amp; recovery</small></span></div>
        <nav className="nav" aria-label="Sections">
          {SECTIONS.map(s => <button key={s} onClick={() => goToSection(s)} aria-current={section === s ? "page" : undefined}>{s}</button>)}
        </nav>
        <button className="btn btn-ghost" onClick={() => goToSection("Profile")} aria-current={section === "Profile" ? "page" : undefined} style={{ marginLeft: "var(--s2)" }}>{me.name || me.email}</button>
      </header>

      <AnimatePresence>
        {progress && <motion.div key="progress" data-testid="app-progress" role="status" aria-live="polite" className="progress" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
          <span>{progress}</span><span className="progress-track"><span className="progress-bar" /></span>
        </motion.div>}
        {err && <motion.div role="alert" className="error-banner" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} key="err">{err}</motion.div>}
      </AnimatePresence>

      <main className="app-main">
        <AnimatePresence mode="wait">
          <motion.div key={section} className="h-full" initial={{ opacity: 0, y: reduce ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduce ? 0 : -8 }} transition={{ duration: motionTokens.duration.fast, ease: motionTokens.easing.smooth }}>
            <Suspense fallback={<div className="section-loading" role="status" aria-live="polite">Loading section…</div>}>
              {section === "Overview" && <Overview metrics={metrics} run={run} net={net} user={me} onProfile={() => goToSection("Profile")} />}
              {section === "Network" && <Network flowNet={flowNet} net={net} onSelect={setSelected} />}
              {section === "Simulate" && <Simulate {...{ dType, setDType: changeDType, target, setTarget, severity, setSeverity, targets, doSimulate, run }} busy={!!progress} />}
              {section === "Recovery" && <Recovery {...{ strategy, setStrategy, doRecover, doRecoverAll, recovery, recoveryAll, run }} busy={!!progress} />}
              {section === "Insights" && <Insights critical={critical} run={run} />}
              {section === "Report" && <Report run={run} net={net} dType={dType} target={target} severity={severity} />}
              {section === "Profile" && <Profile user={me} onUpdate={setMe} onLogout={onLogout} />}
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>

      <AnimatePresence>{selected && section === "Network" && <NodePanel key="panel" node={selected} onClose={() => setSelected(null)} reduce={!!reduce} />}</AnimatePresence>
    </div>
    </MotionConfig>
  );
}

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="#5b6cff" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="3" fill="#22c55e" />
      <path d="M12 3v18M3 12h18" stroke="#5b6cff" strokeWidth="0.6" opacity="0.5" />
    </svg>
  );
}

function NodePanel({ node, onClose, reduce }: { node: RNode; onClose: () => void; reduce: boolean }) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return (
    <motion.aside className="panel" aria-label={`${node.name} details`} initial={{ x: reduce ? 0 : 320, opacity: reduce ? 1 : 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 320, opacity: 0 }} transition={springs.gentle}>
      <div className="spread"><h2 style={{ fontSize: 15 }}>{node.name}</h2><button className="btn btn-ghost" onClick={onClose} aria-label="Close" style={{ padding: "4px 10px" }}>×</button></div>
      <dl style={{ marginTop: "var(--s3)", display: "grid", gap: "var(--s2)", fontSize: 13 }}>
        <div className="spread"><dt className="muted">Type</dt><dd>{node.type}</dd></div>
        <div className="spread"><dt className="muted">Capacity</dt><dd className="mono">{node.capacity}</dd></div>
        <div className="spread"><dt className="muted">Inventory</dt><dd className="mono">{node.inventory}</dd></div>
        <div className="spread"><dt className="muted">Status</dt><dd>{node.status}</dd></div>
        {node.type === "demand" && <div className="spread"><dt className="muted">Demand</dt><dd className="mono">{node.demand}</dd></div>}
      </dl>
    </motion.aside>
  );
}
