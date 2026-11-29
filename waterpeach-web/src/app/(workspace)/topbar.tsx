"use client";

import Image from "next/image";
import { Bell } from "lucide-react";

type TopbarProps = {
  roleLabel: string;
  apiConnected: boolean;
  resetDemo: () => void;
  onNotification: () => void;
  notificationCount?: number;
};

export function Topbar({
  roleLabel,
  apiConnected,
  resetDemo,
  onNotification,
  notificationCount = 0,
}: TopbarProps) {
  return (
    <>
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-mark">
            <Image
              src="/waterpeach_logo.png"
              alt="waterpeach"
              width={38}
              height={38}
              priority
            />
          </span>
          <span className="mobile-brand-name">waterpeach</span>
          {roleLabel !== "Vận hành gian lận" && (
            <button
              className="mobile-notification"
              type="button"
              onClick={onNotification}
              aria-label={
                notificationCount > 0
                  ? `Thông báo, ${notificationCount} mục cần xem`
                  : "Mở thông báo"
              }
            >
              <Bell size={20} aria-hidden="true" />
              {notificationCount > 0 && (
                <span className="mobile-notification-count">
                  {notificationCount > 9 ? "9+" : notificationCount}
                </span>
              )}
            </button>
          )}
          <div className="crumb">
            <span>waterpeach</span>
            <span className="crumb-slash">/</span>
            <b>{roleLabel}</b>
          </div>
        </div>
        <div className="top-actions">
          <button className="reset-demo-top" onClick={resetDemo}>
            Đặt lại dữ liệu demo
          </button>
          <span className="connection-tag" aria-label={apiConnected ? "Đã kết nối" : "Dữ liệu trải nghiệm"}>
            <i />
            {apiConnected ? "Đã kết nối" : "Bản trải nghiệm"}
          </span>
        </div>
      </header>
      <div className="topbar-spacer" aria-hidden="true" />
    </>
  );
}
