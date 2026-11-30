"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LockKeyhole, UserRound, Wallet } from "lucide-react";
import { request } from "@/lib/api-client";
import { saveAuthSession } from "@/lib/auth";
import type { AuthResponse, VictimAgeGroup } from "@/types/api";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [ageGroup, setAgeGroup] = useState<VictimAgeGroup>("55_plus_senior");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setBusy(true);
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
      saveAuthSession(auth, true);
      router.replace("/victim");
    } catch (registerError) {
      setError(
        registerError instanceof Error
          ? registerError.message
          : "Không thể tạo tài khoản. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-form-wrap">
      <Link className="login-back" href="/login/victim">
        <ArrowLeft size={15} /> Quay lại đăng nhập
      </Link>
      <div className="login-role-icon large victim"><Wallet size={24} /></div>
      <div className="login-kicker">TẠO TÀI KHOẢN WATERPEACH</div>
      <h2>Đăng ký tài khoản</h2>
      <p className="login-intro">Tạo tài khoản an toàn bằng số điện thoại của bác.</p>
      <form className="login-form" onSubmit={(event) => void submit(event)}>
        <label>
          Họ và tên
          <span className="login-input-wrap">
            <UserRound size={17} />
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
              maxLength={100}
            />
          </span>
        </label>
        <label>
          Số điện thoại
          <span className="login-input-wrap">
            <UserRound size={17} />
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              inputMode="tel"
              autoComplete="tel"
              placeholder="0901 234 567"
              required
            />
          </span>
        </label>
        <label>
          Độ tuổi
          <select
            className="register-select"
            value={ageGroup}
            onChange={(event) => setAgeGroup(event.target.value as VictimAgeGroup)}
          >
            <option value="55_plus_senior">Trên 55 tuổi</option>
            <option value="26_55_adult">26–55 tuổi</option>
            <option value="18_25_student">18–25 tuổi</option>
            <option value="under_18">Dưới 18 tuổi</option>
          </select>
        </label>
        <label>
          Mật khẩu (ít nhất 6 ký tự)
          <span className="login-input-wrap">
            <LockKeyhole size={17} />
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={6}
              maxLength={128}
              required
            />
          </span>
        </label>
        {error && <div className="login-error" role="alert">{error}</div>}
        <button className="login-submit" type="submit" disabled={busy}>
          {busy ? "Đang tạo tài khoản…" : "Tạo tài khoản"}
        </button>
      </form>
    </div>
  );
}
