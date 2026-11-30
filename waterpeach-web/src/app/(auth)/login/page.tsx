"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Fingerprint,
  HeartHandshake,
  LockKeyhole,
  Wallet,
} from "lucide-react";

const roles = [
  {
    id: "victim",
    title: "Người được bảo vệ",
    description: "Ngân hàng an toàn và bảo vệ tài chính cá nhân",
    icon: Wallet,
  },
  {
    id: "guardian",
    title: "Người giám hộ",
    description: "Theo dõi cảnh báo và hỗ trợ gia đình xác minh",
    icon: HeartHandshake,
  },
  {
    id: "fraud-ops",
    title: "Nhân viên giám sát",
    description: "Không gian điều tra và xử lý gian lận",
    icon: Fingerprint,
  },
];

export default function LoginPage() {
  const [quickLogin, setQuickLogin] = useState(false);
  return (
    <div className="role-picker">
      <div className="login-kicker">CHÀO MỪNG ĐẾN VỚI WATERPEACH</div>
      <h2>Đăng nhập hoặc tạo tài khoản</h2>
      <p>Dùng số điện thoại để đăng nhập hoặc đăng ký tài khoản mới.</p>
      <Link className="login-submit" href="/login/victim">Đăng nhập</Link>
      <Link className="login-quick-toggle" href="/login/register">Tạo tài khoản mới</Link>
      <button className="login-quick-toggle" type="button" onClick={() => setQuickLogin((open) => !open)}>
        {quickLogin ? "Ẩn đăng nhập nhanh" : "Đăng nhập nhanh"}
      </button>
      {quickLogin && <div className="login-role-list" aria-label="Tài khoản trải nghiệm">
        {roles.map(({ id, title, description, icon: Icon }) => (
          <Link className="login-role-card" href={`/login/${id}`} key={id}>
            <span className={`login-role-icon ${id}`}>
              <Icon size={21} />
            </span>
            <span className="login-role-copy">
              <b>{title}</b>
              <small>{description}</small>
            </span>
            <ArrowRight size={18} />
          </Link>
        ))}
      </div>}
      <div className="login-demo-note">
        <LockKeyhole size={16} />
        <span><b>Tài khoản trải nghiệm có sẵn trong đăng nhập nhanh</b></span>
      </div>
    </div>
  );
}
