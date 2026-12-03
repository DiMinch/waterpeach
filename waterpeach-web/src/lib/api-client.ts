import type { UserRole } from "@/types/api";

export class ApiRequestError extends Error {
  status: number;
  errorCode?: string;

  constructor(message: string, status: number, errorCode?: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

function readAccessToken(role?: UserRole): string | null {
  if (typeof window === "undefined") return null;
  try {
    if (role) {
      const roleToken = window.sessionStorage.getItem(`waterpeach-access-token:${role}`);
      if (roleToken) return roleToken;
      const rawUser = window.sessionStorage.getItem("waterpeach-user");
      if (rawUser) {
        const parsed = JSON.parse(rawUser) as { role?: string };
        if (parsed.role === role) {
          return window.sessionStorage.getItem("waterpeach-access-token");
        }
      }
      return null;
    }
    return window.sessionStorage.getItem("waterpeach-access-token");
  } catch {
    return null;
  }
}

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!raw) {
    return "http://localhost:8000/api/v1";
  }
  const normalized = raw.replace(/\/+$/, "");
  return normalized.endsWith("/api/v1") ? normalized : `${normalized}/api/v1`;
}

export function getWsBaseUrl(): string {
  return getApiBaseUrl().replace(/^http/, "ws");
}

const endpoint = getApiBaseUrl();

type ValidationDetailItem = {
  loc?: (string | number)[];
  msg?: string;
};

function formatApiErrorMessage(status: number, body: unknown): string {
  if (body && typeof body === "object") {
    const record = body as { detail?: unknown; error_code?: string };
    if (typeof record.detail === "string" && record.detail.trim()) {
      return record.detail;
    }
    if (Array.isArray(record.detail) && record.detail.length > 0) {
      const messages = record.detail.map((item) => {
        const entry = item as ValidationDetailItem;
        const field = entry.loc?.at(-1);
        if (field === "recipient_account") {
          return "Số tài khoản người nhận phải có ít nhất 4 ký tự.";
        }
        if (field === "amount") {
          return "Số tiền chuyển không hợp lệ.";
        }
        if (field === "recipient_name") {
          return "Vui lòng kiểm tra tên người nhận.";
        }
        return typeof entry.msg === "string" && entry.msg.trim()
          ? entry.msg
          : "Thông tin nhập vào chưa hợp lệ.";
      });
      return Array.from(new Set(messages)).join(" ");
    }
  }
  if (status === 429) {
    return "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít giây.";
  }
  if (status === 413) {
    return "Dữ liệu gửi lên vượt quá giới hạn cho phép.";
  }
  return `Lỗi máy chủ (${status})`;
}

export interface ApiRequestInit extends RequestInit {
  authRole?: UserRole;
  skipAuth?: boolean;
  timeoutMs?: number;
}

export async function request<T>(
  path: string,
  init?: ApiRequestInit,
): Promise<T> {
  const controller = new AbortController();
  const { authRole, skipAuth, timeoutMs = 25000, headers: rawHeaders, ...fetchInit } = init ?? {};
  const timer = window.setTimeout(
    () => controller.abort(new DOMException("Request timed out", "TimeoutError")),
    timeoutMs,
  );
  const headers = new Headers(rawHeaders);
  if (!skipAuth && !headers.has("Authorization")) {
    const token = readAccessToken(authRole);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  try {
    const response = await fetch(`${endpoint}${path}`, {
      ...fetchInit,
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      let parsedBody: unknown = null;
      let errorCode: string | undefined;
      try {
        parsedBody = await response.json();
        if (parsedBody && typeof parsedBody === "object" && "error_code" in parsedBody) {
          errorCode = String((parsedBody as { error_code?: unknown }).error_code ?? "");
        }
      } catch {
        // Keep HTTP status fallback when response has no JSON body.
      }
      throw new ApiRequestError(
        formatApiErrorMessage(response.status, parsedBody),
        response.status,
        errorCode,
      );
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiRequestError) {
      throw error;
    }
    const isAbortOrTimeout =
      controller.signal.aborted ||
      (error instanceof DOMException &&
        (error.name === "AbortError" || error.name === "TimeoutError")) ||
      (error instanceof Error &&
        (error.name === "AbortError" ||
          error.name === "TimeoutError" ||
          /aborted/i.test(error.message)));
    if (isAbortOrTimeout) {
      throw new ApiRequestError(
        "Yêu cầu quá thời gian chờ. Vui lòng thử lại sau ít giây.",
        408,
        "REQUEST_TIMEOUT",
      );
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}
