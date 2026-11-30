"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";

function formatRemaining(expiresAt: string): { text: string; expired: boolean } {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return { text: "Hết giờ chờ · Đang tạm giữ an toàn", expired: true };
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return {
    text: `Còn ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`,
    expired: false,
  };
}

export function CountdownBadge({ expiresAt }: { expiresAt?: string | null }) {
  const [label, setLabel] = useState<{ text: string; expired: boolean } | null>(
    null,
  );

  useEffect(() => {
    if (!expiresAt) return;
    const update = () => setLabel(formatRemaining(expiresAt));
    const initId = window.setTimeout(update, 0);
    const intervalId = window.setInterval(update, 1000);
    return () => {
      window.clearTimeout(initId);
      window.clearInterval(intervalId);
    };
  }, [expiresAt]);

  if (!expiresAt || !label) return null;

  return (
    <span className={`countdown-badge${label.expired ? " expired" : ""}`}>
      <Clock3 size={13} aria-hidden="true" />
      {label.text}
    </span>
  );
}
