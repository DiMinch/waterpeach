"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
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
import type { AuthResponse, UserRole } from "@/types/api";

const demoAccounts: {
  role: UserRole;
  title: string;
  description: string;
  identifier: string;
  password: string;
  path: string;
  icon: typeof Wallet;
}[] = [
  {
    role: "victim",
    title: "Người được bảo vệ",
    description: "Ngân hàng an toàn và bảo vệ tài chính cá nhân",
    identifier: "0901 234 567",
    password: "waterpeach-demo",
    path: "/victim",
    icon: Wallet,
  },
  {
    role: "guardian",
    title: "Người giám hộ",
    description: "Theo dõi cảnh báo và hỗ trợ gia đình xác minh",
    identifier: "0902 345 678",
    password: "waterpeach-demo",
    path: "/guardian",
    icon: HeartHandshake,
  },
  {
    role: "fraud_ops",
    title: "Nhân viên giám sát",
    description: "Không gian điều tra và xử lý gian lận",
    identifier: "0903 456 789",
    password: "waterpeach-demo",
    path: "/fraud-ops",
    icon: Fingerprint,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [quickLoginOpen, setQuickLoginOpen] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState<(typeof demoAccounts)[number] | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function chooseDemo(account: (typeof demoAccounts)[number]) {
    setIdentifier(account.identifier);
    setPassword(account.password);
    setSelectedDemo(account);
    setError("");
    setQuickLoginOpen(false);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!identifier.trim() || !password.trim()) {
      setError("Vui lòng nhập số điện thoại và mật khẩu để tiếp tục.");
      return;
    }

    if (selectedDemo) {
      sessionStorage.setItem("waterpeach-demo-role", selectedDemo.role === "fraud_ops" ? "fraud-ops" : selectedDemo.role);
      router.push(selectedDemo.path);
      return;
    }

    setSubmitting(true);
    try {
      const result = await request<AuthResponse>("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: identifier.trim(), password }),
      });
      sessionStorage.setItem("waterpeach-access-token", result.access_token);
      sessionStorage.setItem("waterpeach-demo-role", result.user.role === "fraud_ops" ? "fraud-ops" : result.user.role);
      const destination = result.user.role === "fraud_ops" ? "/fraud-ops" : `/${result.user.role}`;
      router.push(destination);
    } catch {
      setError("Không thể đăng nhập. Vui lòng kiểm tra số điện thoại, mật khẩu và kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="role-picker login-form-wrap">
      <div className="login-kicker">CHÀO MỪNG ĐẾN VỚI WATERPEACH</div>
      <h2>Đăng nhập tài khoản</h2>
      <p className="login-intro">Dùng số điện thoại và mật khẩu để tiếp tục.</p>

      <form className="login-form" onSubmit={signIn}>
        <label>
          Số điện thoại
          <span className="login-input-wrap">
            <UserRound size={17} />
            <input
              autoComplete="username"
              inputMode="tel"
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value);
                setSelectedDemo(null);
              }}
              placeholder="Nhập số điện thoại"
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
              onChange={(event) => {
                setPassword(event.target.value);
                setSelectedDemo(null);
              }}
              placeholder="Nhập mật khẩu"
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
        {selectedDemo && (
          <div className="login-demo-note" role="status">
            <LockKeyhole size={16} />
            <span><b>Đã điền tài khoản trải nghiệm: {selectedDemo.title}</b></span>
          </div>
        )}
        {error && <div className="login-error" role="alert">{error}</div>}
        <button className="login-submit" type="submit" disabled={submitting}>
          {submitting ? "Đang đăng nhập…" : "Đăng nhập"} <ArrowRight size={17} />
        </button>
      </form>

      <div className="login-quick-section">
        <div className="login-quick-divider"><span>hoặc</span></div>
        <button
          className="login-quick-toggle"
          type="button"
          aria-expanded={quickLoginOpen}
          onClick={() => setQuickLoginOpen((open) => !open)}
        >
          {quickLoginOpen ? "Đóng danh sách tài khoản thử" : "Đăng nhập nhanh · Chọn tài khoản thử"}
        </button>
        {quickLoginOpen && (
          <div className="login-role-list" aria-label="Chọn tài khoản trải nghiệm">
            {demoAccounts.map(({ title, description, role, icon: Icon }, index) => (
              <button
                className="login-role-card login-demo-account"
                key={role}
                type="button"
                onClick={() => chooseDemo(demoAccounts[index])}
              >
                <span className={`login-role-icon ${role === "fraud_ops" ? "fraud-ops" : role}`}>
                  <Icon size={21} />
                </span>
                <span className="login-role-copy">
                  <b>{title}</b>
                  <small>{description}</small>
                </span>
                <ArrowRight size={18} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
