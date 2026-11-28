"use client";

import { useState } from "react";
import Image from "next/image";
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
  ShieldCheck,
  UserRound,
  Wallet,
} from "lucide-react";

export type LoginRole = "victim" | "guardian" | "fraud-ops";

const roles: {
  id: LoginRole;
  title: string;
  description: string;
  icon: typeof Wallet;
  path: string;
}[] = [
  {
    id: "victim",
    title: "Người được bảo vệ",
    description: "Ngân hàng an toàn và bảo vệ tài chính cá nhân",
    icon: Wallet,
    path: "/victim",
  },
  {
    id: "guardian",
    title: "Người giám hộ",
    description: "Theo dõi cảnh báo và hỗ trợ gia đình xác minh",
    icon: HeartHandshake,
    path: "/guardian",
  },
  {
    id: "fraud-ops",
    title: "Nhân viên giám sát",
    description: "Không gian điều tra và xử lý gian lận",
    icon: Fingerprint,
    path: "/fraud-ops",
  },
];

export function LoginScreen({ role }: { role?: LoginRole }) {
  const router = useRouter();
  const selected = roles.find((item) => item.id === role);
  const [identifier, setIdentifier] = useState(
    role === "victim"
      ? "0901 234 567"
      : role === "guardian"
        ? "anh.nam@example.com"
        : "linh.ops@example.com",
  );
  const [password, setPassword] = useState("waterpeach-demo");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  function enterDemo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError("Vui lòng nhập đầy đủ thông tin để tiếp tục.");
      return;
    }
    if (!selected) return;
    sessionStorage.setItem("waterpeach-demo-role", selected.id);
    router.push(selected.path);
  }

  return (
    <main className="login-shell">
      <section className="login-story">
        <Link className="login-brand" href="/login">
          <span className="login-logo">
            <Image
              src="/waterpeach_logo.png"
              alt=""
              width={44}
              height={44}
              priority
            />
          </span>
          <span>
            waterpeach<small>FAMILY FINANCIAL SAFETY</small>
          </span>
        </Link>
        <div className="story-copy">
          <span className="story-badge">
            <ShieldCheck size={15} /> BẢO VỆ TÀI CHÍNH GIA ĐÌNH
          </span>
          <h1>
            An tâm hơn,
            <br />
            <em>vì có gia đình.</em>
          </h1>
          <p>
            waterpeach kết nối người thân và công nghệ AI để nhận diện giao dịch
            bất thường, giúp gia đình kịp thời bảo vệ nhau.
          </p>
        </div>
        <div className="story-trust">
          <span className="trust-avatars">
            <i>BM</i>
            <i>AN</i>
            <i>CL</i>
          </span>
          <span>
            <b>Gia đình cùng bảo vệ nhau</b>
            <small>Riêng tư · Chủ động · An toàn</small>
          </span>
          <ShieldCheck className="trust-check" size={20} />
        </div>
        <span className="story-orb story-orb-a" />
        <span className="story-orb story-orb-b" />
      </section>
      <section className="login-content">
        <div className="login-top-note"></div>
        {!selected ? (
          <div className="role-picker">
            <div className="login-kicker">CHÀO MỪNG ĐẾN VỚI WATERPEACH</div>
            <h2>
              Đăng nhập
              <br />
            </h2>
            <p>Chọn không gian phù hợp để tiếp tục.</p>
            <div className="login-role-list">
              {roles.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    className="login-role-card"
                    href={`/login/${item.id}`}
                    key={item.id}
                  >
                    <span className={`login-role-icon ${item.id}`}>
                      <Icon size={21} />
                    </span>
                    <span className="login-role-copy">
                      <b>{item.title}</b>
                      <small>{item.description}</small>
                    </span>
                    <ArrowRight size={18} />
                  </Link>
                );
              })}
            </div>
            <div className="login-demo-note">
              <LockKeyhole size={16} />
              <span>
                <b>Đang ở chế độ trải nghiệm</b>
                <small>Chưa kết nối hệ thống xác thực tài khoản thật.</small>
              </span>
            </div>
          </div>
        ) : (
          <div className="login-form-wrap">
            <Link className="login-back" href="/login">
              <ArrowLeft size={15} /> Chọn vai trò khác
            </Link>
            <div className={`login-role-icon large ${selected.id}`}>
              <selected.icon size={24} />
            </div>
            <div className="login-kicker">
              ĐĂNG NHẬP · {selected.title.toUpperCase()}
            </div>
            <h2>
              Xin chào,
              <br />
            </h2>
            <p className="login-intro">
              Nhập thông tin để mở không gian làm việc của bạn.
            </p>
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
              <button className="login-submit" type="submit">
                Tiếp tục vào bản demo <ArrowRight size={17} />
              </button>
            </form>
            <div className="login-demo-note">
              <LockKeyhole size={16} />
              <span>
                <b>Giao diện demo</b>
                <small>
                  Thông tin này không được gửi tới máy chủ. Xác thực thật chưa
                  được cấu hình.
                </small>
              </span>
            </div>
          </div>
        )}
        <footer className="login-footer">
          <span>© 2026 waterpeach</span>
          <span>
            <ShieldCheck size={13} /> Bảo vệ quyền riêng tư của bạn
          </span>
        </footer>
      </section>
    </main>
  );
}
