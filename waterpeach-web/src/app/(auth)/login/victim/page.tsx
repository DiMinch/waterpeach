"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
  Wallet,
} from "lucide-react";

export default function VictimLoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("0901 234 567");
  const [password, setPassword] = useState("waterpeach-demo");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  function enterDemo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError("Vui lòng nhập đầy đủ thông tin để tiếp tục.");
      return;
    }
    sessionStorage.setItem("waterpeach-demo-role", "victim");
    router.push("/victim");
  }
  // Mẫu đăng nhập dành cho người được bảo vệ; tài khoản được điền sẵn để demo.
  return (
    <div className="login-form-wrap">
      <Link className="login-back" href="/login">
        <ArrowLeft size={15} /> Quay lại
      </Link>
      <div className="login-role-icon large victim">
        <Wallet size={24} />
      </div>
      <h2>THÔNG TIN ĐĂNG NHẬP</h2>
      <form className="login-form" onSubmit={enterDemo}>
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
        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}
        <button className="login-submit" type="submit">
          Tiếp tục
        </button>
      </form>
    </div>
  );
}
