export type EntryView = "splash" | "login" | "app";

export function entryViewForLocation(pathname: string): EntryView {
  return pathname.replace(/\/+$/, "") === "/login" ? "login" : "splash";
}

export function showLogin() {
  window.history.replaceState({}, "", "/login");
}

export function showApp() {
  window.history.replaceState({}, "", "/");
}
