/** 1.101.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): what the signed-in person may see - the level of every section of
 * the menu from `/auth/status` (one request for the whole page), the test connection of an administrator. */
import { useEffect, useState } from "react";

export type Level = "none" | "view" | "run" | "edit" | "admin";
export const LEVEL_RANK: Record<Level, number> = { none: 0, view: 1, run: 2, edit: 3, admin: 4 };
export const LEVEL_TITLES: Record<Level, string> = { none: "Немає", view: "Перегляд", run: "Запуск", edit: "Зміни", admin: "Адміністрування" };

export type AuthUser = {
  kind: string; username: string; name: string; email: string; roles: string[]; provider: string; permissions: string[];
  sections: Record<string, Level>; flags: string[]; stand_admin: boolean;
  preview: null | { invite: string; note: string; by: string };
};
export type AuthStatus = {
  mode: string; ready: boolean; problem: string; users_problem?: string; login_required?: boolean;
  providers: { id: string; title: string }[]; user: AuthUser | null; permissions: string[];
  sections: Record<string, Level>; account_url: string;
};

/** The section of the menu that a mode of the page belongs to (the process of BPMN goes with the tests). */
export const MODE_SECTION: Record<string, string> = {
  architecture: "architecture", process: "tests", tests: "tests", results: "results", prep: "prep", api: "api",
  contours: "contours", pipelines: "pipelines", dev: "dev", edt: "edt", itsm: "itsm", access: "system",
};

let shared: Promise<AuthStatus | null> | null = null;

export function loadStatus(fresh = false): Promise<AuthStatus | null> {
  if (!shared || fresh) {
    shared = fetch("/api/v1/auth/status").then((response) => response.ok ? response.json() : null).catch(() => null);
  }
  return shared;
}

export function useAuthStatus(): AuthStatus | null | undefined {
  const [status, setStatus] = useState<AuthStatus | null | undefined>(undefined);
  useEffect(() => { let alive = true; loadStatus().then((value) => { if (alive) setStatus(value); }); return () => { alive = false; }; }, []);
  return status;
}

/** A section is shown when the level there is at least «view»; without the sign-in (mode off) - everything. */
export function canSee(status: AuthStatus | null | undefined, section: string, level: Level = "view"): boolean {
  if (!status || status.mode === "off") return true;
  const have = (status.sections || {})[section] || "none";
  return LEVEL_RANK[have] >= LEVEL_RANK[level];
}

export function seesAnything(status: AuthStatus | null | undefined): boolean {
  if (!status || status.mode === "off") return true;
  return Object.values(status.sections || {}).some((level) => LEVEL_RANK[level] >= 1);
}

export function isStandAdmin(status: AuthStatus | null | undefined): boolean {
  if (!status || status.mode === "off") return true;
  if (!status.user) return status.mode === "optional";
  return !!status.user.stand_admin && !status.user.preview;
}

/** 1.104.1: the test connection - only a person signed in with the administration of the stand (never anonymous). */
export function canPreview(status: AuthStatus | null | undefined): boolean {
  const user = status?.user;
  return !!user && user.kind === "user" && !!user.stand_admin && !user.preview;
}

export async function endPreview() {
  await fetch("/api/v1/auth/preview/end", { method: "POST" }).catch(() => null);
  try { sessionStorage.setItem("aftertime-access-tab", "invites"); } catch { /* storage off: the first tab */ }
  window.location.href = "/#/access/invites";
  window.location.reload();
}
