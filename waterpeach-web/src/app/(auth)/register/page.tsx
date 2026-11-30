"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Phone,
  UserRound,
} from "lucide-react";
import { request } from "@/lib/api-client";
import { roleToPath, saveAuthSession } from "@/lib/auth-session";
import type { AuthResponse, VictimAgeGroup } from "@/types/api";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [ageGroup, setAgeGroup] = useState<VictimAgeGroup>("55_plus_senior");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submitRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!name.trim() || !phone.trim() || password.length < 6) {
      setError("Vui lòng nhập họ tên, số điện thoại hợp lệ và mật khẩu từ 6 ký tự.");
      return;
    }
    setSubmitting(true);
    try {
      const auth = await request<AuthResponse>("/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          password,
          age_group: ageGroup,
        }),
      });
      saveAuthSession(auth);
      router.push(roleToPath(auth.user.role));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể đăng ký tài khoản. Vui lòng thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="role-picker login-form-wrap">
      <Link className="login-back" href="/login">
        <ArrowLeft size={15} /> Quay lại đăng nhập
      </Link>
      <div className="login-kicker">ĐĂNG KÝ TÀI KHOẢN BẢO VỆ</div>
      <h2>Tạo tài khoản mới</h2>
      <p className="login-intro">
        Khởi tạo ví an toàn được bảo vệ bởi Vòng tròn tin cậy gia đình.
      </p>

      <form className="login-form" onSubmit={submitRegister}>
        <label>
          Họ và tên
          <span className="login-input-wrap">
            <UserRound size={17} />
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Bác Hùng"
            />
          </span>
        </label>
        <label>
          Số điện thoại
          <span className="login-input-wrap">
            <Phone size={17} />
            <input
              required
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09xxxxxxxx"
            />
          </span>
        </label>
        <label>
          Nhóm độ tuổi (AI điều chỉnh giọng văn bảo vệ)
          <select
            className="p1-select"
            value={ageGroup}
            onChange={(e) => setAgeGroup(e.target.value as VictimAgeGroup)}
          >
            <option value="55_plus_senior">Từ 55 tuổi trở lên</option>
            <option value="26_55_adult">26 – 55 tuổi</option>
            <option value="18_25_student">18 – 25 tuổi (Sinh viên)</option>
            <option value="under_18">Dưới 18 tuổi</option>
          </select>
        </label>
        <label>
          Mật khẩu (tối thiểu 6 ký tự)
          <span className="login-input-wrap">
            <LockKeyhole size={17} />
            <input
              required
              minLength={6}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}
        <button className="login-submit" type="submit" disabled={submitting}>
          {submitting ? "Đang tạo tài khoản…" : "Đăng ký & bắt đầu"}{" "}
          <ArrowRight size={17} />
        </button>
      </form>
    </div>
  );
}
