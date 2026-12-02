import { request } from "@/lib/api-client";
import type { AuthResponse, AuthUser, UserRole } from "@/types/api";

const TOKEN_KEY = "waterpeach-access-token";
const ROLE_KEY = "waterpeach-demo-role";
const USER_KEY = "waterpeach-user";
const ROLES: readonly UserRole[] = ["victim", "guardian", "fraud_ops"];
const AUTH_STORAGE_KEYS = [
  TOKEN_KEY,
  ROLE_KEY,
  USER_KEY,
  ...ROLES.flatMap((role) => [`${TOKEN_KEY}:${role}`, `${USER_KEY}:${role}`]),
] as const;

const DEMO_CREDENTIALS: Record<UserRole, { phone: string; password: string }> = {
  victim: { phone: "0901234567", password: "waterpeach-demo" },
  guardian: { phone: "0987001122", password: "waterpeach-demo" },
  fraud_ops: { phone: "0909888777", password: "waterpeach-demo" },
};

export function roleToPath(role: UserRole): string {
  return role === "fraud_ops" ? "/fraud-ops" : `/${role}`;
}

export function redirectToRoleHome(role: UserRole): void {
  window.location.replace(roleToPath(role));
}

export function saveAuthSession(auth: AuthResponse): void {
  const role = auth.user.role;
  const serializedUser = JSON.stringify(auth.user);
  sessionStorage.setItem(TOKEN_KEY, auth.access_token);
  sessionStorage.setItem(`${TOKEN_KEY}:${role}`, auth.access_token);
  sessionStorage.setItem(ROLE_KEY, role === "fraud_ops" ? "fraud-ops" : role);
  sessionStorage.setItem(USER_KEY, serializedUser);
  sessionStorage.setItem(`${USER_KEY}:${role}`, serializedUser);
}

export function getAuthToken(role?: UserRole): string | null {
  if (typeof window === "undefined") return null;
  try {
    if (role) {
      const roleToken = sessionStorage.getItem(`${TOKEN_KEY}:${role}`);
      if (roleToken) return roleToken;
      const rawUser = sessionStorage.getItem(USER_KEY);
      if (rawUser) {
        const parsed = JSON.parse(rawUser) as AuthUser;
        if (parsed.role === role) {
          return sessionStorage.getItem(TOKEN_KEY);
        }
      }
      return null;
    }
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function readStoredAuthUser(expectedRole: UserRole): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const token = getAuthToken(expectedRole);
    if (!token) return null;
    const roleRaw = sessionStorage.getItem(`${USER_KEY}:${expectedRole}`);
    if (roleRaw) {
      const parsed = JSON.parse(roleRaw) as AuthUser;
      if (parsed.role === expectedRole) return parsed;
    }
    const raw = sessionStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    return parsed.role === expectedRole ? parsed : null;
  } catch {
    return null;
  }
}

export async function ensureDemoAuthSession(role: UserRole): Promise<AuthUser | null> {
  const existing = readStoredAuthUser(role);
  if (existing && getAuthToken(role)) {
    return existing;
  }
  try {
    const creds = DEMO_CREDENTIALS[role];
    const result = await loginWithPassword({
      phone: creds.phone,
      password: creds.password,
      role,
    });
    return result.user;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;

  for (const key of AUTH_STORAGE_KEYS) {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Storage can be unavailable in restricted browser contexts.
    }
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Continue clearing the other auth keys and finish the logout redirect.
    }
  }
}

export async function loginWithPassword(payload: {
  phone: string;
  password: string;
  role?: UserRole;
}): Promise<AuthResponse> {
  const result = await request<AuthResponse>("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    skipAuth: true,
  });
  saveAuthSession(result);
  return result;
}
