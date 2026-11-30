"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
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
  X,
} from "lucide-react";
import { loginWithPassword, roleToPath } from "@/lib/auth-session";
import type { UserRole } from "@/types/api";

const demoAccounts: {
  role: UserRole;
  title: string;
  description: string;
  identifier: string;
  password: string;
  icon: typeof Wallet;
}[] = [
  {
    role: "victim",
    title: "Người được bảo vệ",
    description: "Bác Minh · Ngân hàng an toàn và bảo vệ tài chính cá nhân",
    identifier: "0901 234 567",
    password: "waterpeach-demo",
    icon: Wallet,
  },
  {
    role: "guardian",
    title: "Người giám hộ",
    description: "Anh Nam · Theo dõi cảnh báo và hỗ trợ gia đình xác minh",
    identifier: "0987 001 122",
    password: "waterpeach-demo",
    icon: HeartHandshake,
  },
  {
    role: "fraud_ops",
    title: "Nhân viên giám sát",
    description: "Chị Linh · Không gian điều tra và xử lý gian lận",
    identifier: "0909 888 777",
    password: "waterpeach-demo",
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

  useEffect(() => {
    if (!quickLoginOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setQuickLoginOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [quickLoginOpen]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!identifier.trim() || !password.trim()) {
      setError("Vui lòng nhập số điện thoại và mật khẩu để tiếp tục.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await loginWithPassword({
        phone: identifier.trim(),
        password,
        role: selectedDemo?.role,
      });
      router.push(roleToPath(result.user.role));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể đăng nhập. Vui lòng kiểm tra số điện thoại, mật khẩu và kết nối máy chủ.",
      );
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
          aria-haspopup="dialog"
          aria-expanded={quickLoginOpen}
          onClick={() => setQuickLoginOpen(true)}
        >
          Đăng nhập nhanh · Chọn tài khoản thử
        </button>
        <div className="login-footer-links">
          <Link href="/register">Chưa có tài khoản? Đăng ký ngay</Link>
          <Link href="/demo">Split-View Demo &amp; B2B SDK Playground</Link>
        </div>
      </div>

      {quickLoginOpen && (
        <div
          className="login-modal-backdrop"
          role="presentation"
          onClick={() => setQuickLoginOpen(false)}
        >
          <section
            className="login-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-login-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="login-modal-head">
              <div>
                <h3 id="quick-login-title">Chọn tài khoản đăng nhập nhanh</h3>
                <p>Chọn một vai trò để điền nhanh số điện thoại và mật khẩu mẫu.</p>
              </div>
              <button
                type="button"
                className="login-modal-close"
                aria-label="Đóng"
                onClick={() => setQuickLoginOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="login-role-list" aria-label="Chọn tài khoản trải nghiệm">
              {demoAccounts.map(({ title, description, identifier: demoPhone, role, icon: Icon }, index) => (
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
                    <span className="login-role-phone">{demoPhone}</span>
                  </span>
                  <ArrowRight size={18} />
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
