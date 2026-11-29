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
  return (
    <div className="role-picker">
      {/* Trang chọn không gian làm việc theo vai trò người dùng. */}
      <div className="login-kicker">CHÀO MỪNG ĐẾN VỚI WATERPEACH</div>
      <h2>Đăng nhập</h2>
      <p>Chọn tài khoản phù hợp để tiếp tục.</p>
      <div className="login-role-list">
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
      </div>
      <div className="login-demo-note">
        <LockKeyhole size={16} />
        <span>
          <b>Đang ở chế độ trải nghiệm</b>
        </span>
      </div>
    </div>
  );
}
