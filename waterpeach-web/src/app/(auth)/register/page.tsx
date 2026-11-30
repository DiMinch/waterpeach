"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Eye,
  EyeOff,
  HeartHandshake,
  LockKeyhole,
  Phone,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { request } from "@/lib/api-client";
import { roleToPath, saveAuthSession } from "@/lib/auth-session";
import type { AuthResponse, RegisterRequest, VictimAgeGroup } from "@/types/api";

function classifyAgeGroupFromBirthYear(
  birthYear: number,
  referenceYear: number,
): {
  age: number;
  ageGroup: VictimAgeGroup;
  label: string;
} {
  const age = Math.max(0, referenceYear - birthYear);
  if (age < 18) {
    return {
      age,
      ageGroup: "under_18",
      label: "Dưới 18 tuổi · Giọng văn bảo vệ học sinh",
    };
  }
  if (age <= 25) {
    return {
      age,
      ageGroup: "18_25_student",
      label: "18–25 tuổi · Giọng văn bảo vệ sinh viên / người trẻ",
    };
  }
  if (age < 55) {
    return {
      age,
      ageGroup: "26_55_adult",
      label: "26–54 tuổi · Giọng văn cảnh báo ngắn gọn, trực diện",
    };
  }
  return {
    age,
    ageGroup: "55_plus_senior",
    label: "Từ 55 tuổi trở lên · Giọng văn nhẹ nhàng, dễ đọc cho người lớn tuổi",
  };
}

export default function RegisterPage() {
  const router = useRouter();
  const [currentYear, setCurrentYear] = useState(2026);
  const [role, setRole] = useState<"victim" | "guardian">("guardian");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [birthYearInput, setBirthYearInput] = useState("1962");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = window.setTimeout(() => {
      setCurrentYear(new Date().getFullYear());
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const parsedYear = Number(birthYearInput);
  const validBirthYear =
    Number.isInteger(parsedYear) && parsedYear >= 1920 && parsedYear <= currentYear - 10;
  const ageInfo =
    role === "victim" && validBirthYear
      ? classifyAgeGroupFromBirthYear(parsedYear, currentYear)
      : null;

  async function submitRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!name.trim() || !phone.trim() || password.length < 6) {
      setError("Vui lòng nhập họ tên, số điện thoại hợp lệ và mật khẩu từ 6 ký tự.");
      return;
    }
    if (role === "victim" && (!validBirthYear || !ageInfo)) {
      setError(`Vui lòng nhập năm sinh hợp lệ (từ 1920 đến ${currentYear - 10}).`);
      return;
    }
    setSubmitting(true);
    try {
      const payload: RegisterRequest =
        role === "victim" && ageInfo
          ? {
              name: name.trim(),
              phone: phone.trim(),
              password,
              role,
              birth_year: parsedYear,
              age_group: ageInfo.ageGroup,
            }
          : {
              name: name.trim(),
              phone: phone.trim(),
              password,
              role,
              age_group: "26_55_adult",
            };
      const auth = await request<AuthResponse>("/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
      <div className="login-kicker">ĐĂNG KÝ TÀI KHOẢN WATERPEACH</div>
      <h2>Tạo tài khoản mới</h2>
      <p className="login-intro">
        {role === "guardian"
          ? "Người giám hộ có thể tạo và liên kết tài khoản bảo vệ cho bố mẹ ngay sau khi đăng nhập."
          : "Mở ví an toàn cho riêng mình, sau đó mời con cháu giám hộ bằng số điện thoại."}
      </p>

      <form className="login-form" onSubmit={submitRegister}>
        <div className="register-role-group">
          <span className="register-field-title">Bạn đang đăng ký với vai trò nào?</span>
          <div className="register-role-list" role="radiogroup" aria-label="Chọn loại tài khoản">
            <button
              type="button"
              role="radio"
              aria-checked={role === "guardian"}
              className={`register-role-option ${role === "guardian" ? "is-active" : ""}`}
              onClick={() => setRole("guardian")}
            >
              <span className="register-radio-dot" aria-hidden="true" />
              <span className="register-role-icon">
                <HeartHandshake size={19} />
              </span>
              <span className="register-role-copy">
                <b>Người giám hộ (Con cháu / Người thân)</b>
                <small>Tạo hoặc liên kết tài khoản cho bố mẹ và nhận cảnh báo xác minh</small>
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={role === "victim"}
              className={`register-role-option ${role === "victim" ? "is-active" : ""}`}
              onClick={() => setRole("victim")}
            >
              <span className="register-radio-dot" aria-hidden="true" />
              <span className="register-role-icon">
                <ShieldCheck size={19} />
              </span>
              <span className="register-role-copy">
                <b>Người được bảo vệ (Bố mẹ / Cá nhân)</b>
                <small>Mở ví an toàn cho bản thân và thêm người thân vào Vòng tròn tin cậy</small>
              </span>
            </button>
          </div>
        </div>

        <label>
          Họ và tên
          <span className="login-input-wrap">
            <UserRound size={17} />
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={role === "victim" ? "Ví dụ: Bác Hùng" : "Ví dụ: Anh Nam"}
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
        {role === "victim" && (
          <label>
            Năm sinh
            <span className="login-input-wrap">
              <Calendar size={17} />
              <input
                required
                type="number"
                inputMode="numeric"
                min={1920}
                max={currentYear - 10}
                value={birthYearInput}
                onChange={(e) => setBirthYearInput(e.target.value)}
                placeholder="Ví dụ: 1962"
              />
            </span>
            {ageInfo && (
              <span className="register-age-badge" aria-live="polite">
                Tự động phân loại ({ageInfo.age} tuổi): {ageInfo.label}
              </span>
            )}
          </label>
        )}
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
