import { request } from "@/lib/api-client";
import type { AuthResponse, AuthUser, UserRole } from "@/types/api";

const TOKEN_KEY = "waterpeach-access-token";
const ROLE_KEY = "waterpeach-demo-role";
const USER_KEY = "waterpeach-user";

export function roleToPath(role: UserRole): string {
  return role === "fraud_ops" ? "/fraud-ops" : `/${role}`;
}

export function saveAuthSession(auth: AuthResponse): void {
  sessionStorage.setItem(TOKEN_KEY, auth.access_token);
  sessionStorage.setItem(
    ROLE_KEY,
    auth.user.role === "fraud_ops" ? "fraud-ops" : auth.user.role,
  );
  sessionStorage.setItem(USER_KEY, JSON.stringify(auth.user));
}

export function readStoredAuthUser(expectedRole: UserRole): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    return parsed.role === expectedRole ? parsed : null;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(ROLE_KEY);
  sessionStorage.removeItem(USER_KEY);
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
  });
  saveAuthSession(result);
  return result;
}
