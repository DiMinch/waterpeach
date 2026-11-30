"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  HeartHandshake,
  LockKeyhole,
  UserRound,
  Wallet,
} from "lucide-react";
import { request } from "@/lib/api-client";
import { saveAuthSession } from "@/lib/auth";
import type { AuthResponse, UserRole } from "@/types/api";

const roleRoutes: Record<UserRole, string> = {
  victim: "/victim",
  guardian: "/guardian",
  fraud_ops: "/fraud-ops",
};

const demoAccounts: Record<UserRole, { phone: string; password: string }> = {
  victim: { phone: "0901234567", password: "waterpeach-demo" },
  guardian: { phone: "0987001122", password: "waterpeach-demo" },
  fraud_ops: { phone: "0909888777", password: "waterpeach-demo" },
};

const roleIcons = {
  victim: Wallet,
  guardian: HeartHandshake,
  fraud_ops: Fingerprint,
};

export function RoleLoginForm({
  role,
  title,
  icon,
}: {
  role?: UserRole;
  title?: string;
  icon?: keyof typeof roleIcons;
}) {
  const Icon = icon ? roleIcons[icon] : null;
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [quickLogin, setQuickLogin] = useState(false);
  const [quickLoginOpen, setQuickLoginOpen] = useState(false);

  function prefillDemo(demoRole: UserRole): void {
    setPhone(demoAccounts[demoRole].phone);
    setPassword(demoAccounts[demoRole].password);
    setQuickLoginOpen(false);
    setQuickLogin(true);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const auth = await request<AuthResponse>("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          password,
          ...(role ? { role } : {}),
        }),
      });
      saveAuthSession(auth, remember);
      router.replace(roleRoutes[auth.user.role]);
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Không thể đăng nhập. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-form-wrap">
      {role && (
        <Link className="login-back" href="/login">
          <ArrowLeft size={15} /> Quay lại đăng nhập
        </Link>
      )}
      {Icon && (
        <div className={`login-role-icon large ${role?.replace("_", "-")}`}>
          <Icon size={24} />
        </div>
      )}
      <div className="login-kicker">
        {role
          ? `ĐĂNG NHẬP · ${title?.toLocaleUpperCase("vi-VN")}`
          : "ĐĂNG NHẬP"}
      </div>
      <h2>{role ? "Xin chào," : "Chào mừng trở lại"}</h2>
      <p className="login-intro">
        Đăng nhập bằng số điện thoại và mật khẩu của bạn.
      </p>
      <form className="login-form" onSubmit={(event) => void submit(event)}>
        <label>
          Số điện thoại
          <span className="login-input-wrap">
            <UserRound size={17} />
            <input
              autoComplete="username"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0901 234 567"
              required
            />
          </span>
        </label>
        <label>
          Mật khẩu
          <span className="login-input-wrap">
            <LockKeyhole size={17} />
            <input
              autoComplete="current-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Nhập mật khẩu"
              required
            />
            <button
              type="button"
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>

        <div className="login-form-options">
          <label className="remember-option">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            Ghi nhớ đăng nhập
          </label>
          <span className="login-help-note">Quên mật khẩu?</span>
        </div>

        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}
        <button className="login-submit" type="submit" disabled={busy}>
          {busy ? "Đang đăng nhập…" : "Tiếp tục"}
        </button>
      </form>
      {role && !quickLogin && (
        <button
          className="login-quick-toggle"
          type="button"
          onClick={() => prefillDemo(role)}
        >
          Đăng nhập nhanh · Điền tài khoản trải nghiệm
        </button>
      )}
      {!role && (
        <p className="login-register-link">
          Chưa có tài khoản? <Link href="/login/register">Tạo tài khoản</Link>
        </p>
      )}
      {!role && (
        <>
          <button
            className="login-quick-toggle"
            type="button"
            aria-expanded={quickLoginOpen}
            onClick={() => setQuickLoginOpen((open) => !open)}
          >
            {quickLoginOpen
              ? "Ẩn đăng nhập nhanh"
              : "Đăng nhập nhanh - Tài khoản trải nghiệm"}
          </button>
          {quickLoginOpen && (
            <div className="login-role-list" aria-label="Tài khoản trải nghiệm">
              {(
                [
                  ["victim", "Tài khoản cá nhân", Wallet],
                  ["guardian", "Tài khoản người thân", HeartHandshake],
                  ["fraud_ops", "Tài khoản nhân viên", Fingerprint],
                ] as const
              ).map(([demoRole, label, DemoIcon]) => (
                <button
                  className="login-role-card"
                  type="button"
                  key={demoRole}
                  onClick={() => prefillDemo(demoRole)}
                >
                  <span
                    className={`login-role-icon ${demoRole.replace("_", "-")}`}
                  >
                    <DemoIcon size={21} />
                  </span>
                  <span className="login-role-copy">
                    <b>{label}</b>
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
