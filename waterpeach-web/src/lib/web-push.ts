import { request } from "@/lib/api-client";
import type { PushSubscriptionOut, PushUnsubscribeResponse } from "@/types/api";

const PUSH_TOKEN_KEY = "waterpeach-fcm-token";

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator
  );
}

export function getStoredPushToken(userId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`${PUSH_TOKEN_KEY}:${userId}`);
  } catch {
    return null;
  }
}

export async function enableGuardianWebPush(userId: string): Promise<{
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  subscription: PushSubscriptionOut | null;
}> {
  if (!isWebPushSupported()) {
    return { supported: false, permission: "unsupported", subscription: null };
  }

  let permission = window.Notification.permission;
  if (permission === "default") {
    permission = await window.Notification.requestPermission();
  }
  if (permission !== "granted") {
    return { supported: true, permission, subscription: null };
  }

  try {
    await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  } catch {
    // Non-fatal in preview/restricted contexts; server subscription still works.
  }

  let token = getStoredPushToken(userId);
  if (!token) {
    token = `fcm_web_${userId}_${crypto.randomUUID()}`;
    try {
      window.localStorage.setItem(`${PUSH_TOKEN_KEY}:${userId}`, token);
    } catch {
      // Ignore storage quota errors.
    }
  }

  const subscription = await request<PushSubscriptionOut>("/notifications/push/subscribe", {
    method: "POST",
    authRole: "guardian",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fcm_token: token,
      platform: "web",
      device_label: navigator.userAgent.includes("Mobile")
        ? "Trình duyệt Di động"
        : "Trình duyệt Web",
    }),
  });

  return { supported: true, permission, subscription };
}

export async function disableGuardianWebPush(userId: string): Promise<void> {
  const token = getStoredPushToken(userId);
  if (!token) return;
  try {
    await request<PushUnsubscribeResponse>(
      `/notifications/push/subscribe?fcm_token=${encodeURIComponent(token)}`,
      { method: "DELETE", authRole: "guardian" },
    );
  } finally {
    try {
      window.localStorage.removeItem(`${PUSH_TOKEN_KEY}:${userId}`);
    } catch {
      // Ignore storage errors.
    }
  }
}

export async function showCoolingOffBrowserNotification(payload: {
  tx_id?: unknown;
  amount?: unknown;
}): Promise<void> {
  if (!isWebPushSupported() || window.Notification.permission !== "granted") {
    return;
  }
  if (typeof document !== "undefined" && !document.hidden) {
    return;
  }
  const amountNum = Number(payload.amount ?? 0);
  const amountText = amountNum > 0 ? `${new Intl.NumberFormat("vi-VN").format(amountNum)} ₫` : "";
  const title = "Cảnh báo Cầu dao xã hội · Waterpeach";
  const body = `Giao dịch ${amountText} của người thân đang tạm giữ chờ bạn xác minh.`;

  try {
    const reg = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
    if (reg) {
      await reg.showNotification(title, {
        body,
        icon: "/pwa-icon-192.png",
        tag: payload.tx_id ? `wp-alert-${String(payload.tx_id)}` : "wp-alert",
        data: { url: "/guardian" },
      });
      return;
    }
  } catch {
    // Fallback to window.Notification if SW registration unavailable.
  }

  try {
    new window.Notification(title, { body, icon: "/pwa-icon-192.png" });
  } catch {
    // Ignore restricted Notification constructor on mobile browsers.
  }
}
