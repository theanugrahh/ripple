export type NodeType = "supplier" | "plant" | "warehouse" | "demand";
export interface RNode {
  id: string; name: string; type: NodeType; capacity: number; inventory: number;
  status: string; demand: number; position: [number, number];
}
export interface RRoute {
  id: string; source: string; target: string; capacity: number; cost: number;
  transit_time: number; status: string;
}
export interface Network { id: string; name: string; nodes: RNode[]; routes: RRoute[]; }

export type DisruptionType =
  "supplier_shutdown" | "factory_breakdown" | "route_blockage" | "demand_surge" | "partial";

export interface FlowAnalysis {
  fulfilled: number; total_demand: number; unmet_demand: number; fulfilment_rate: number;
  total_cost: number; available_supply: number; active_routes: number;
  route_flows: Record<string, number>; bottlenecks: string[];
  demand_fulfilled: Record<string, number>; demand_unmet: Record<string, number>;
}

const apiOrigin = String(import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
if (import.meta.env.PROD && !apiOrigin) throw new Error("VITE_API_URL is required for production");
const API = `${apiOrigin}/api`;
export interface User { id: string; email: string; name: string; company: string; role: string; created_at: string; }

const request = (path: string, init: RequestInit = {}) =>
  fetch(`${API}${path}`, { ...init, credentials: "include" });
const getJson = <T>(path: string) => request(path).then(j<T>);
const postJson = (path: string, body?: unknown) =>
  request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

export const auth = {
  me: async (signal?: AbortSignal): Promise<User | null> => {
    const r = await request("/auth/me", { signal });
    if (r.status === 401) return null;
    return j<User>(r);
  },
  register: (b: { email: string; password: string; name: string; company: string; accept_terms: boolean; accept_privacy: boolean; accept_data: boolean }) => postJson("/auth/register", b).then(j<User>),
  login: (b: { email: string; password: string }) => postJson("/auth/login", b).then(j<User>),
  logout: () => postJson("/auth/logout").then(j<{ ok: boolean }>),
  testProfile: () => postJson("/auth/test-profile").then(j<User>),
  updateProfile: (b: { name: string; company: string }) =>
    request("/auth/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(j<User>),
};
async function j<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let detail = "";
    try { detail = await r.text(); } catch { detail = ""; }
    throw new Error(`${r.status} ${detail}`);
  }
  return r.json() as Promise<T>;
}

export const api = {
  health: (signal?: AbortSignal) => request("/health", { signal }).then(j<{ status: string }>),
  demo: () => getJson<Network>("/network/demo"),
  metrics: () => getJson<FlowAnalysis>("/network/metrics"),
  runSim: (disruption: { type: DisruptionType; target_id: string; severity: number }) =>
    request("/simulations/run", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disruption }),
    }).then(j<SimulationRun>),
  recover: (body: { disruption: { type: DisruptionType; target_id: string; severity: number }; strategy: string; priority_penalty?: number }) =>
    request("/recovery/plan", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).then(j<RecoveryPlan>),
  criticality: () => request("/criticality/analyse", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(j<CriticalItem[]>),
  recoverAll: (body: { disruption: { type: DisruptionType; target_id: string; severity: number }; priority_penalty?: number }) =>
    request("/recovery/plan-all", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, strategy: "maximum_fulfilment" }) }).then(j<RecoverAll>),
  compare: (disruptions: { type: DisruptionType; target_id: string; severity: number }[]) =>
    request("/simulations/compare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disruptions }) }).then(j<CompareResult>),
  history: () => getJson<HistoryRow[]>("/simulations/history"),
  exportUrl: (id: string) => `${API}/simulations/${encodeURIComponent(id)}/export`,
};

export interface ComparisonRow { metric: string; normal: number; disrupted: number; recovered: number; }
export interface SimulationRun {
  id: string; normal: FlowAnalysis; disrupted: FlowAnalysis; recovered: FlowAnalysis;
  comparison: ComparisonRow[]; directly_affected: string[]; indirectly_affected: string[];
  shortage_regions: string[]; bottlenecks: string[]; affected_routes?: string[];
}
export interface RecoveryPlan {
  strategy: string; recovered_quantity: number; unmet_demand: number; recovery_cost: number;
  alternate_suppliers: string[]; new_routes: string[]; bottlenecks: string[]; note: string;
}
export interface CriticalItem { entity_id: string; entity_type: string; impact: number; f_baseline: number; f_failure: number; }
export interface RecoverAll { plans: RecoveryPlan[]; ranked: RecoveryPlan[]; best: RecoveryPlan | null; }
export interface CompareScenario { label: string; fulfilled_drop: number; unmet_increase: number; recovered_quantity: number; fulfilment_rate_disrupted: number; disrupted_fulfilled: number; recovered_fulfilled: number; }
export interface CompareResult { normal_fulfilled: number; scenarios: CompareScenario[]; most_damaging: CompareScenario | null; }
export interface HistoryRow{ id: string; scenario_id: string; created_at: string; normal: FlowAnalysis; disrupted: FlowAnalysis; recovered: FlowAnalysis; comparison: ComparisonRow[]; }
