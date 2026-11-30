import Image from "next/image";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="login-shell mobile-app">
      {/* Cột giới thiệu thương hiệu, thông điệp an toàn và cam kết riêng tư. */}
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
            An tâm hơn, <em>vì có gia đình.</em>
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
      {/* Cột nội dung trang con: chọn vai trò hoặc nhập thông tin đăng nhập. */}
      <section className="login-content">
        <div className="login-top-note" aria-label="Kết nối an toàn">
          <span className="secure-dot" />
          <span>BẢO MẬT KẾT NỐI</span>
        </div>
        {children}
        <footer className="login-footer">
          <span>© 2026 waterpeach</span>
        </footer>
      </section>
    </main>
  );
}
