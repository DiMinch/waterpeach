import type { AuthResponse, AuthUser } from "@/types/api";

const TOKEN_KEY = "waterpeach-access-token";
const USER_KEY = "waterpeach-auth-user";

export function saveAuthSession(auth: AuthResponse, remember: boolean): void {
  const target = remember ? window.localStorage : window.sessionStorage;
  const other = remember ? window.sessionStorage : window.localStorage;
  other.removeItem(TOKEN_KEY);
  other.removeItem(USER_KEY);
  target.setItem(TOKEN_KEY, auth.access_token);
  target.setItem(USER_KEY, JSON.stringify(auth.user));
  window.sessionStorage.setItem("waterpeach-demo-role", auth.user.role);
}

export function getAccessToken(): string | null {
  return (
    window.sessionStorage.getItem(TOKEN_KEY) ??
    window.localStorage.getItem(TOKEN_KEY)
  );
}

export function getAuthUser(): AuthUser | null {
  const serialized =
    window.sessionStorage.getItem(USER_KEY) ??
    window.localStorage.getItem(USER_KEY);
  if (!serialized) return null;
  try {
    return JSON.parse(serialized) as AuthUser;
  } catch {
    clearAuthSession();
    return null;
  }
}

export function clearAuthSession(): void {
  for (const storage of [window.sessionStorage, window.localStorage]) {
    storage.removeItem(TOKEN_KEY);
    storage.removeItem(USER_KEY);
    storage.removeItem("waterpeach-demo-role");
  }
}
