"use client";

import { useState } from "react";
import Link from "next/link";
import { fmt } from "../workspace-utils";
import { CountdownBadge } from "../countdown-badge";
import { WorkspaceMobileNav } from "../mobile-nav";
import type { ProtectedMember } from "@/types/api";
import type { Decision, GuardianPage, Persisted, Tx } from "../workspace-types";
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Check,
  ChevronRight,
  CircleHelp,
  LockKeyhole,
  KeyRound,
  LogOut,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  FileText,
  Sparkles,
  Users,
  UserCircle2,
} from "lucide-react";

function ProfileSettings({
  onLogout,
  onInfo,
}: {
  onLogout: () => void;
  onInfo: (title: string) => void;
}) {
  return (
    <div className="profile-settings-list">
      <button onClick={() => onInfo("Hồ sơ của tôi")}>
        <UserCircle2 />
        <span>
          Hồ sơ của tôi<small>Thông tin cá nhân và tài khoản</small>
        </span>
        <ChevronRight />
      </button>
      <button onClick={() => onInfo("Bảo mật")}>
        <ShieldCheck />
        <span>
          Bảo mật<small>Quyền riêng tư và bảo vệ tài khoản</small>
        </span>
        <ChevronRight />
      </button>
      <button onClick={() => onInfo("Thay đổi mật khẩu")}>
        <KeyRound />
        <span>
          Thay đổi mật khẩu<small>Cập nhật mật khẩu đăng nhập</small>
        </span>
        <ChevronRight />
      </button>
      <button onClick={() => onInfo("Chính sách")}>
        <FileText />
        <span>
          Chính sách<small>Quyền riêng tư và điều khoản sử dụng</small>
        </span>
        <ChevronRight />
      </button>
      <Link href="/login" onClick={onLogout}>
        <LogOut />
        <span>Đăng xuất</span>
        <ChevronRight />
      </Link>
    </div>
  );
}

export function GuardianPanel({
  data,
  currentUserName,
  protectedMembers,
  decide,
  logout,
  page,
}: {
  data: Persisted;
  currentUserName: string;
  protectedMembers: ProtectedMember[];
  decide: (tx: Tx, decision: Decision) => void;
  logout: () => void;
  page: GuardianPage;
}) {
  const primaryMember = protectedMembers[0];
  const activePage = page;
  const [profileSection, setProfileSection] = useState("");
  const navigation: {
    id: GuardianPage;
    label: string;
    href: string;
    icon: LucideIcon;
  }[] = [
    {
      id: "alerts",
      label: "Cảnh báo",
      href: "/guardian",
      icon: Bell,
    },
    {
      id: "feed",
      label: "Bảng tin",
      href: "/guardian/feed",
      icon: ShieldCheck,
    },
    {
      id: "family",
      label: "Gia đình",
      href: "/guardian/family",
      icon: Users,
    },
    {
      id: "profile",
      label: "Hồ sơ",
      href: "/guardian/profile",
      icon: UserCircle2,
    },
  ];
  const pending = data.transactions.filter(
    (tx) =>
      tx.status === "cooling_off" &&
      (tx.decision === "pending" || tx.decision === "hold_verify"),
  );
  return (
    <div className="guardian-view">
      {/* Thẻ số liệu và giao dịch đang chờ người giám hộ xác minh. */}
      {activePage === "alerts" && (
        <>
          <div className="summary-grid">
            <div className="summary-card">
              <span className="summary-icon amber">
                <Bell size={17} />
              </span>
              <small>Chờ anh xác minh</small>
              <b>{pending.length.toString().padStart(2, "0")}</b>
              <span className="summary-caption">Cảnh báo cần xem</span>
            </div>
            <div className="summary-card">
              <span className="summary-icon green">
                <ShieldCheck size={17} />
              </span>
              <small>Đã được xử lý</small>
              <b>
                {data.transactions
                  .filter((tx) => tx.decision !== "pending")
                  .length.toString()
                  .padStart(2, "0")}
              </b>
              <span className="summary-caption">Cảnh báo đã xử lý</span>
            </div>
            <div className="summary-card">
              <span className="summary-icon violet">
                <Users size={17} />
              </span>
              <small>Người thân được bảo vệ</small>
              <b>{protectedMembers.length.toString().padStart(2, "0")}</b>
              <span className="summary-caption">
                {primaryMember
                  ? `${primaryMember.victim_name} · ${primaryMember.relationship}`
                  : "Chưa có thành viên liên kết"}
              </span>
            </div>
          </div>
          <div className="guardian-section-head" id="guardian-alerts">
            <div>
              <h2>Cần anh kiểm tra</h2>
              <p>
                Chỉ hiển thị giao dịch cần xác minh, bảo vệ riêng tư của bố.
              </p>
            </div>
            <span className="count-pill">{pending.length} đang chờ</span>
          </div>
          {pending.length ? (
            pending.map((tx) => (
              <div className="alert-card" key={tx.id}>
                <div className="alert-top">
                  <div className="alert-avatar">
                    {(tx.victimName ?? "BM")
                      .split(" ")
                      .map((part) => part[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div>
                    <b>
                      {tx.victimName ?? primaryMember?.victim_name ?? "Người thân"}{" "}
                      <span>· {tx.relationship ?? primaryMember?.relationship ?? "Gia đình"}</span>
                    </b>
                    <small>Giao dịch cần kiểm tra · {tx.created}</small>
                    <CountdownBadge expiresAt={tx.coolingOffExpiresAt} />
                  </div>
                  <span className="critical-tag">
                    <i /> NGUY CƠ CAO
                  </span>
                </div>
                <div className="alert-amount">
                  <small>ĐỊNH CHUYỂN ĐẾN {tx.bank.toUpperCase()}</small>
                  <b>{fmt(tx.amount)}</b>
                  <span>
                    {tx.recipient} · {tx.account}
                  </span>
                </div>
                <div className="risk-explanation">
                  <span>
                    <Sparkles size={16} />
                  </span>
                  <div>
                    <b>waterpeach nhận thấy điều này đáng lo</b>
                    <p>“{tx.reason}”</p>
                  </div>
                  <span className="risk-score">
                    {tx.score}
                    <small>RỦI RO</small>
                  </span>
                </div>
                {tx.verificationQuestions && tx.verificationQuestions.length > 0 && (
                  <div className="guardian-questions-box">
                    <b>Gợi ý 3 câu hỏi xác minh nhẹ nhàng</b>
                    <ul>
                      {tx.verificationQuestions.map((question) => (
                        <li key={question}>{question}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="guardian-actions">
                  <button
                    className="action-red"
                    onClick={() => decide(tx, "flag_scam")}
                  >
                    <ShieldAlert size={17} />
                    <span>
                      <b>Báo lừa đảo</b>
                      <small>Chặn giao dịch</small>
                    </span>
                  </button>
                  <button
                    className="action-yellow"
                    onClick={() => decide(tx, "hold_verify")}
                  >
                    <CircleHelp size={17} />
                    <span>
                      <b>Hỏi thêm</b>
                      <small>Giữ lại 30 phút</small>
                    </span>
                  </button>
                  <button
                    className="action-green"
                    onClick={() => decide(tx, "approve_safe")}
                  >
                    <Check size={17} />
                    <span>
                      <b>An toàn</b>
                      <small>Mở khóa chuyển tiền</small>
                    </span>
                  </button>
                </div>
                <div className="call-reminder">
                  <MessageCircle size={15} /> Chưa chắc? Gọi cho bố bằng số điện
                  thoại anh đã lưu.
                </div>
              </div>
            ))
          ) : (
            <div className="empty-card">
              <span className="empty-check">
                <ShieldCheck />
              </span>
              <h3>Chưa có cảnh báo cần xử lý</h3>
              <p>
                Khi bố cần anh xác minh một giao dịch, thông báo sẽ xuất hiện ở
                đây.
              </p>
            </div>
          )}
        </>
      )}
      {/* Bảng tin an toàn và khuyến nghị phòng tránh lừa đảo. */}
      {activePage === "feed" && (
        <section className="white-card feed-card" id="guardian-feed">
          <div className="section-row">
            <div>
              <h2>Bảng tin an toàn gia đình</h2>
              <p>Những điều gia đình nên biết</p>
            </div>
            <span className="feed-mark">
              <ShieldCheck size={17} />
            </span>
          </div>
          {data.feed.map((item, i) => (
            <div className="feed-row" key={`${item}-${i}`}>
              <span className="feed-dot" />
              <div>
                <b>{item}</b>
                <small>
                  {i === 0 ? "Vừa cập nhật" : "Gợi ý bảo mật · waterpeach"}
                </small>
              </div>
            </div>
          ))}
        </section>
      )}
      {/* Danh sách người thân liên kết cùng thông tin quyền riêng tư. */}
      {activePage === "family" && (
        <div className="guardian-family-page">
          {protectedMembers.length ? (
            protectedMembers.map((member) => (
              <section className="white-card guardian-member-card" key={member.link_id}>
                <span className="alert-avatar">
                  {member.victim_name
                    .split(" ")
                    .map((part) => part[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <div>
                  <h2>{member.victim_name}</h2>
                  <p>
                    {member.relationship} · Người thân được bảo vệ
                    {member.pending_alerts > 0
                      ? ` (${member.pending_alerts} cảnh báo chờ)`
                      : ""}
                  </p>
                  <span className="member-status">
                    <Check size={14} /> Đang liên kết
                  </span>
                </div>
              </section>
            ))
          ) : (
            <section className="white-card guardian-member-card">
              <span className="alert-avatar">WT</span>
              <div>
                <h2>Chưa có thành viên được liên kết</h2>
                <p>Khi người thân mời bạn vào Vòng tròn tin cậy, thông tin sẽ hiển thị ở đây.</p>
              </div>
            </section>
          )}
          <section className="white-card privacy-card" id="guardian-family">
            <span className="privacy-icon">
              <LockKeyhole />
            </span>
            <h3>Riêng tư theo thiết kế</h3>
            <p>
              Anh chỉ thấy cảnh báo cần xác minh. Số dư và giao dịch thường ngày
              của bố luôn riêng tư.
            </p>
            <div className="privacy-proof">
              <Check size={15} /> Không xem số dư <Check size={15} /> Không theo
              dõi thường ngày
            </div>
          </section>
        </div>
      )}
      {/* Hồ sơ, bảo mật, chính sách và đăng xuất. */}
      {activePage === "profile" && (
        <section className="role-profile-card" id="guardian-profile">
          <div className="section-row">
            <div>
              <span className="eyebrow">TÀI KHOẢN</span>
              <h2>Hồ sơ của bạn</h2>
              <p>{currentUserName} · Người thân được liên kết</p>
            </div>
          </div>
          <ProfileSettings
            onLogout={logout}
            onInfo={(title) => setProfileSection(title)}
          />
          {profileSection && (
            <p className="profile-inline-message">
              {profileSection === "Hồ sơ của tôi"
                ? `${currentUserName} · Đang bảo vệ ${protectedMembers.length} người thân.`
                : profileSection === "Bảo mật"
                  ? "Phiên đăng nhập đang được bảo vệ an toàn."
                  : profileSection === "Chính sách"
                    ? "Waterpeach chỉ chia sẻ cảnh báo cần xác minh với người thân."
                    : "Tùy chọn này hiện chưa khả dụng."}
            </p>
          )}
        </section>
      )}
      <WorkspaceMobileNav
        label="Điều hướng Người thân"
        activeId={activePage}
        items={navigation.map((item) => ({
          id: item.id,
          label: item.label,
          icon: item.icon,
          href: item.href,
          badge: item.id === "alerts" ? pending.length : undefined,
        }))}
      />
    </div>
  );
}
