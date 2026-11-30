"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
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

export function RoleLoginForm({
  role,
  title,
  Icon,
}: {
  role: UserRole;
  title: string;
  Icon: LucideIcon;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [quickLogin, setQuickLogin] = useState(false);

  function prefillDemo(): void {
    setPhone(demoAccounts[role].phone);
    setPassword(demoAccounts[role].password);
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
        body: JSON.stringify({ phone: phone.trim(), password, role }),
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
      <Link className="login-back" href="/login">
        <ArrowLeft size={15} /> Chọn vai trò khác
      </Link>
      <div className={`login-role-icon large ${role.replace("_", "-")}`}>
        <Icon size={24} />
      </div>
      <div className="login-kicker">
        ĐĂNG NHẬP · {title.toLocaleUpperCase("vi-VN")}
      </div>
      <h2>Xin chào,</h2>
      <p className="login-intro">Đăng nhập bằng số điện thoại đã đăng ký.</p>
      <form className="login-form" onSubmit={(event) => void submit(event)}>
        {quickLogin && (
          <div className="login-demo-note">
            <LockKeyhole size={16} />
            <span>
              <b>Tài khoản trải nghiệm</b>
            </span>
          </div>
        )}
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
          <span className="login-help-note">Quên mật khẩu? Liên hệ hỗ trợ.</span>
        </div>
        {error && <div className="login-error" role="alert">{error}</div>}
        <button className="login-submit" type="submit" disabled={busy}>
          {busy ? "Đang đăng nhập…" : "Tiếp tục"}
          {!busy && <ArrowRight size={17} />}
        </button>
      </form>
      {!quickLogin && (
        <button
          className="login-quick-toggle"
          type="button"
          onClick={prefillDemo}
        >
          Đăng nhập nhanh · Điền tài khoản trải nghiệm
        </button>
      )}
      {role === "victim" && (
        <p className="login-register-link">
          Chưa có tài khoản? <Link href="/login/register">Tạo tài khoản</Link>
        </p>
      )}
    </div>
  );
}
