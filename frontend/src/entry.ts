export type EntryView = "splash" | "login" | "app" | "blocked" | "not-found";

export function entryViewForLocation(pathname: string): EntryView {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/login") return "login";
  if (path === "/") return "splash";
  if (path === "/admin" || path.startsWith("/admin/")) return "blocked";
  return "not-found";
}

export function showLogin() {
  window.history.replaceState({}, "", "/login");
}

export function showApp() {
  window.history.replaceState({}, "", "/");
}
