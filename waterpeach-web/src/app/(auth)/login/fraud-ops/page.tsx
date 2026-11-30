"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  LockKeyhole,
  UserRound,
} from "lucide-react";

import { loginWithPassword, roleToPath } from "@/lib/auth-session";

export default function FraudOpsLoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [quickLogin, setQuickLogin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  function prefillDemo() {
    setIdentifier("0909 888 777");
    setPassword("waterpeach-demo");
    setQuickLogin(true);
    setError("");
  }
  async function enterDemo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!identifier.trim() || !password.trim()) {
      setError("Vui lòng nhập đầy đủ số điện thoại và mật khẩu để tiếp tục.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await loginWithPassword({
        phone: identifier.trim(),
        password,
        role: "fraud_ops",
      });
      router.push(roleToPath(result.user.role));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể đăng nhập. Vui lòng kiểm tra thông tin và kết nối máy chủ.",
      );
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <div className="login-form-wrap">
      <Link className="login-back" href="/login">
        <ArrowLeft size={15} /> Chọn vai trò khác
      </Link>
      <div className="login-role-icon large fraud-ops">
        <Fingerprint size={24} />
      </div>
      <div className="login-kicker">ĐĂNG NHẬP · NHÂN VIÊN GIÁM SÁT</div>
      <h2>Xin chào,</h2>
      <p className="login-intro">
        Nhập thông tin để mở không gian làm việc của bạn.
      </p>
      <form className="login-form" onSubmit={enterDemo}>
        {quickLogin && <div className="login-demo-note"><LockKeyhole size={16} /><span><b>Tài khoản trải nghiệm</b></span></div>}
        <label>
          Tài khoản
          <span className="login-input-wrap">
            <UserRound size={17} />
            <input
              autoComplete="username"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="Số điện thoại hoặc email"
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
            />
            <button
              type="button"
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>
        <div className="login-form-options">
          <label className="remember-option">
            <input type="checkbox" defaultChecked /> Ghi nhớ đăng nhập
          </label>
          <button
            type="button"
            onClick={() =>
              setError(
                "Tài khoản demo không sử dụng chức năng đặt lại mật khẩu.",
              )
            }
          >
            Quên mật khẩu?
          </button>
        </div>
        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}
        <button className="login-submit" type="submit" disabled={submitting}>
          {submitting ? "Đang đăng nhập…" : "Tiếp tục"} <ArrowRight size={17} />
        </button>
      </form>
      {!quickLogin && <button className="login-quick-toggle" type="button" onClick={prefillDemo}>Đăng nhập nhanh · Điền tài khoản trải nghiệm</button>}
      {quickLogin && <div className="login-demo-note">
        <LockKeyhole size={16} />
        <span>
          <b>Tài khoản trải nghiệm</b>
          <small>
            Thông tin đăng nhập mẫu không được gửi tới máy chủ.
          </small>
        </span>
      </div>}
    </div>
  );
}
