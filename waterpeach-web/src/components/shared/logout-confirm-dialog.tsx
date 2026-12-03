"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { LogOut } from "lucide-react";

export function LogoutConfirmDialog({
  open,
  onCancel,
  onConfirm,
  roleName,
  contained = false,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  roleName: string;
  contained?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open || typeof document === "undefined") return null;

  const content = (
    <div
      className={contained ? "mobile-app-modal-backdrop" : "logout-dialog-backdrop"}
      style={
        contained
          ? undefined
          : {
              position: "fixed",
              zIndex: 10000,
              inset: 0,
              boxSizing: "border-box",
              display: "grid",
              placeItems: "center",
              overflowY: "auto",
              paddingTop: "max(16px, env(safe-area-inset-top))",
              paddingRight: 16,
              paddingBottom: "max(16px, env(safe-area-inset-bottom))",
              paddingLeft: 16,
              background: "rgb(12 28 46 / 55%)",
              overscrollBehavior: "contain",
            }
      }
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        className={contained ? "mobile-app-dialog-card" : "logout-dialog"}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="logout-dialog-title"
        aria-describedby="logout-dialog-description"
        style={
          contained
            ? undefined
            : {
                position: "relative",
                boxSizing: "border-box",
                width: "min(420px, 100%)",
                maxHeight:
                  "calc(100dvh - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom))",
                overflowY: "auto",
                padding: "clamp(18px, 5vw, 26px)",
                border: "1px solid #e5eaf0",
                borderRadius: 16,
                background: "#fff",
                boxShadow: "0 20px 70px rgb(0 0 0 / 24%)",
              }
        }
      >
        <span
          className="logout-dialog-icon"
          aria-hidden="true"
          style={{
            width: 44,
            height: 44,
            display: "grid",
            placeItems: "center",
            borderRadius: 13,
            background: "#fff0ee",
            color: "#b94346",
          }}
        >
          <LogOut size={21} />
        </span>
        <h2
          id="logout-dialog-title"
          style={{ margin: "16px 0 8px", color: "#18354e", fontSize: contained ? 19 : "clamp(19px, 5vw, 22px)", lineHeight: 1.3 }}
        >
          Xác nhận đăng xuất?
        </h2>
        <p
          id="logout-dialog-description"
          style={{ margin: 0, color: "#5e6f81", fontSize: 14, lineHeight: 1.55, overflowWrap: "anywhere" }}
        >
          Bạn có chắc muốn đăng xuất khỏi tài khoản {roleName} không?
        </p>
        <div
          className="logout-dialog-actions"
          style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 10, marginTop: 22 }}
        >
          <button
            type="button"
            onClick={onCancel}
            style={{ minWidth: 104, minHeight: 44, padding: "8px 14px", border: "1px solid #d8e0e8", borderRadius: 9, background: "#fff", color: "#29445e", font: "inherit", fontSize: 14, fontWeight: 650 }}
          >
            Ở lại
          </button>
          <button
            type="button"
            className="logout-dialog-confirm"
            onClick={onConfirm}
            style={{ minWidth: 104, minHeight: 44, padding: "8px 14px", border: "1px solid #b94346", borderRadius: 9, background: "#b94346", color: "#fff", font: "inherit", fontSize: 14, fontWeight: 650 }}
          >
            Đăng xuất
          </button>
        </div>
      </section>
    </div>
  );

  return contained ? content : createPortal(content, document.body);
}
