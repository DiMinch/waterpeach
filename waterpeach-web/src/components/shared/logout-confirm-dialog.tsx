"use client";

import { createPortal } from "react-dom";
import { LogOut } from "lucide-react";

export function LogoutConfirmDialog({
  open,
  onCancel,
  onConfirm,
  roleName,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  roleName: string;
}) {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="logout-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        className="logout-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="logout-dialog-title"
        aria-describedby="logout-dialog-description"
      >
        <span className="logout-dialog-icon" aria-hidden="true">
          <LogOut size={21} />
        </span>
        <h2 id="logout-dialog-title">Xác nhận đăng xuất?</h2>
        <p id="logout-dialog-description">
          Bạn có chắc muốn đăng xuất khỏi tài khoản {roleName} không?
        </p>
        <div className="logout-dialog-actions">
          <button type="button" onClick={onCancel}>
            Ở lại
          </button>
          <button type="button" className="logout-dialog-confirm" onClick={onConfirm}>
            Đăng xuất
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
