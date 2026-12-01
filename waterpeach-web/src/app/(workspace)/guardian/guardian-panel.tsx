"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { fmt, riskLabel, tacticLabel } from "../workspace-utils";
import { CountdownBadge } from "../countdown-badge";
import { WorkspaceMobileNav } from "../mobile-nav";
import type { AddProtectedMemberRequest, ProtectedMember } from "@/types/api";
import type {
  Decision,
  GuardianPage,
  Persisted,
  ScamResult,
  Tx,
} from "../workspace-types";
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Check,
  ChevronRight,
  CircleHelp,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Plus,
  ShieldAlert,
  ShieldCheck,
  FileText,
  Heart,
  Sparkles,
  Users,
  UserCircle2,
} from "lucide-react";

function ProfileSettings({
  activeSection,
  onLogout,
  onSelect,
}: {
  activeSection: string;
  onLogout: () => void;
  onSelect: (title: string) => void;
}) {
  return (
    <div className="profile-settings-list">
      <button
        type="button"
        className={activeSection === "Hồ sơ của tôi" ? "is-selected" : ""}
        onClick={() => onSelect("Hồ sơ của tôi")}
      >
        <UserCircle2 />
        <span>
          Hồ sơ của tôi
          <small>Thông tin cá nhân và thành viên được bảo vệ</small>
        </span>
        <ChevronRight />
      </button>
      <button
        type="button"
        className={activeSection === "Bảo mật" ? "is-selected" : ""}
        onClick={() => onSelect("Bảo mật")}
      >
        <ShieldCheck />
        <span>
          Bảo mật<small>Quyền riêng tư và bảo vệ tài khoản</small>
        </span>
        <ChevronRight />
      </button>
      <button
        type="button"
        className={activeSection === "Chính sách" ? "is-selected" : ""}
        onClick={() => onSelect("Chính sách")}
      >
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
  decidingTxId,
  scamText,
  setScamText,
  scamFile,
  setScamFile,
  scamResult,
  analyzeScam,
  busy,
  addProtectedMember,
  logout,
  page,
}: {
  data: Persisted;
  currentUserName: string;
  protectedMembers: ProtectedMember[];
  decide: (tx: Tx, decision: Decision) => void;
  decidingTxId: string | null;
  scamText: string;
  setScamText: (v: string) => void;
  scamFile: File | null;
  setScamFile: (v: File | null) => void;
  scamResult: ScamResult | null;
  analyzeScam: (event: React.FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  addProtectedMember: (
    member: Omit<AddProtectedMemberRequest, "guardian_id">,
  ) => Promise<boolean>;
  logout: () => void;
  page: GuardianPage;
}) {
  const primaryMember = protectedMembers[0];
  const activePage = page;
  const [profileSection, setProfileSection] = useState("");
  const [alertTab, setAlertTab] = useState<"pending" | "history">("pending");
  const [addOpen, setAddOpen] = useState(false);
  const [victimName, setVictimName] = useState("");
  const [victimPhone, setVictimPhone] = useState("");
  const [birthYear, setBirthYear] = useState("1960");
  const [relationship, setRelationship] = useState("Con trai");
  const [victimPassword, setVictimPassword] = useState("");
  const [adding, setAdding] = useState(false);

  async function submitProtectedMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedYear = Number(birthYear);
    if (
      !victimName.trim() ||
      !victimPhone.trim() ||
      !relationship.trim() ||
      victimPassword.length < 6 ||
      !Number.isInteger(parsedYear) ||
      parsedYear < 1900 ||
      parsedYear > 2026
    ) {
      return;
    }
    setAdding(true);
    try {
      const ok = await addProtectedMember({
        victim_name: victimName.trim(),
        victim_phone: victimPhone.trim(),
        birth_year: parsedYear,
        relationship: relationship.trim(),
        password: victimPassword,
      });
      if (ok) {
        setVictimName("");
        setVictimPhone("");
        setVictimPassword("");
        setAddOpen(false);
      }
    } finally {
      setAdding(false);
    }
  }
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
  const history = data.transactions.filter(
    (tx) =>
      tx.status !== "cooling_off" ||
      tx.decision === "flag_scam" ||
      tx.decision === "approve_safe",
  );
  return (
    <div className="guardian-view">
      {/* Bố cục tối giản: 3 KPI gọn 1 hàng, lối tắt quét lừa đảo và tab Chờ xử lý / Lịch sử. */}
      {activePage === "alerts" && (
        <>
          <div className="guardian-kpi-strip" aria-label="Tổng quan nhanh">
            <div
              className={`guardian-kpi-cell ${pending.length > 0 ? "is-alert" : ""}`}
            >
              <span>Chờ xử lý</span>
              <b>{pending.length}</b>
            </div>
            <div className="guardian-kpi-cell is-safe">
              <span>Đã xử lý</span>
              <b>{history.length}</b>
            </div>
            <div className="guardian-kpi-cell">
              <span>Người thân</span>
              <b>{protectedMembers.length}</b>
            </div>
          </div>

          <Link
            href="/guardian/feed#scam-check"
            className="guardian-scam-shortcut"
          >
            <Sparkles size={15} />
            <span>Quét ảnh chụp màn hình / tin nhắn lừa đảo cùng AI</span>
            <ChevronRight size={15} />
          </Link>

          <div
            className="guardian-alert-tabs"
            role="tablist"
            aria-label="Phân loại cảnh báo"
          >
            <button
              type="button"
              role="tab"
              aria-selected={alertTab === "pending"}
              className={alertTab === "pending" ? "is-active" : ""}
              onClick={() => setAlertTab("pending")}
            >
              Cần xử lý ({pending.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={alertTab === "history"}
              className={alertTab === "history" ? "is-active" : ""}
              onClick={() => setAlertTab("history")}
            >
              Lịch sử cảnh báo ({history.length})
            </button>
          </div>

          {alertTab === "pending" ? (
            <>
              <div className="guardian-section-head" id="guardian-alerts">
                <div>
                  <h2>Cần bạn kiểm tra</h2>
                  <p>
                    Chỉ hiển thị giao dịch bất thường cần xác minh, tôn trọng
                    riêng tư của người thân.
                  </p>
                </div>
                <span className="count-pill">{pending.length} đang chờ</span>
              </div>
              {pending.length ? (
                pending.map((tx) => {
                  const isBusy = decidingTxId === tx.id;
                  return (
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
                            {tx.victimName ??
                              primaryMember?.victim_name ??
                              "Người thân"}{" "}
                            <span>
                              ·{" "}
                              {tx.relationship ??
                                primaryMember?.relationship ??
                                "Gia đình"}
                            </span>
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
                          <b>waterpeach nhận thấy dấu hiệu rủi ro</b>
                          <p>“{tx.reason}”</p>
                        </div>
                        <span className="risk-score">
                          {tx.score}
                          <small>RỦI RO</small>
                        </span>
                      </div>
                      {tx.verificationQuestions &&
                        tx.verificationQuestions.length > 0 && (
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
                          type="button"
                          className="action-red"
                          disabled={isBusy}
                          onClick={() => decide(tx, "flag_scam")}
                        >
                          <ShieldAlert size={17} />
                          <span>
                            <b>{isBusy ? "Đang chặn…" : "Báo lừa đảo"}</b>
                            <small>Chặn giao dịch</small>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="action-yellow"
                          disabled={isBusy}
                          onClick={() => decide(tx, "hold_verify")}
                        >
                          <CircleHelp size={17} />
                          <span>
                            <b>{isBusy ? "Đang giữ…" : "Hỏi thêm"}</b>
                            <small>Giữ lại 30 phút</small>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="action-green"
                          disabled={isBusy}
                          onClick={() => decide(tx, "approve_safe")}
                        >
                          <Check size={17} />
                          <span>
                            <b>{isBusy ? "Đang mở…" : "An toàn"}</b>
                            <small>Mở khóa chuyển tiền</small>
                          </span>
                        </button>
                      </div>
                      <div className="call-reminder">
                        <MessageCircle size={15} /> Chưa chắc chắn? Hãy gọi điện
                        trực tiếp cho người thân bằng số đã lưu.
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="empty-card">
                  <span className="empty-check">
                    <ShieldCheck />
                  </span>
                  <h3>Chưa có cảnh báo cần xử lý</h3>
                  <p>
                    Khi người thân có giao dịch cần bạn xác minh, thông báo sẽ
                    xuất hiện ở đây.
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="guardian-history-list" id="guardian-history">
              <div className="guardian-section-head">
                <div>
                  <h2>Lịch sử cảnh báo đã xử lý</h2>
                  <p>
                    Các giao dịch bất thường đã được bạn hoặc bộ phận vận hành
                    chốt phương án.
                  </p>
                </div>
                <span className="count-pill">{history.length} mục</span>
              </div>
              {history.length ? (
                history.map((tx) => {
                  const isBlocked =
                    tx.status === "blocked" || tx.decision === "flag_scam";
                  return (
                    <article className="guardian-history-card" key={tx.id}>
                      <div className="guardian-history-top">
                        <div>
                          <b>
                            {tx.victimName ??
                              primaryMember?.victim_name ??
                              "Người thân"}{" "}
                            → {tx.recipient}
                          </b>
                          <small>
                            {tx.bank} · {tx.account} · {tx.created}
                          </small>
                        </div>
                        <span
                          className={`guardian-history-badge ${isBlocked ? "is-blocked" : "is-safe"}`}
                        >
                          {isBlocked
                            ? "Đã chặn lừa đảo"
                            : "Đã xác nhận an toàn"}
                        </span>
                      </div>
                      <div className="guardian-history-meta">
                        <b>{fmt(tx.amount)}</b>
                        <span>Điểm rủi ro: {tx.score}/100</span>
                      </div>
                      <p>{tx.reason}</p>
                    </article>
                  );
                })
              ) : (
                <div className="empty-card">
                  <span className="empty-check">
                    <ShieldCheck />
                  </span>
                  <h3>Chưa có lịch sử cảnh báo</h3>
                  <p>
                    Những cảnh báo sau khi bạn bấm Chặn hoặc An toàn sẽ được lưu
                    lại ở đây để tiện đối chiếu.
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {/* Bảng tin an toàn: tích hợp quét ảnh/ghi âm/tin nhắn lừa đảo & khuyến nghị gia đình. */}
      {activePage === "feed" && (
        <div className="guardian-feed-stack">
          <section
            className="white-card scam-card guardian-scam-card"
            id="scam-check"
          >
            <div className="section-row">
              <div>
                <span className="eyebrow">KIỂM TRA ĐA PHƯƠNG THỨC</span>
                <h2>Quét ảnh, tin nhắn hoặc ghi âm lừa đảo</h2>
                <p>
                  Tải ảnh chụp màn hình (Zalo/SMS), file ghi âm cuộc gọi hoặc
                  dán nội dung đáng ngờ để AI phân tích và chia sẻ cho cả gia
                  đình.
                </p>
              </div>
            </div>
            <form onSubmit={analyzeScam}>
              <label className="upload-area">
                <input
                  type="file"
                  accept="image/*,audio/*"
                  onChange={(e) => setScamFile(e.target.files?.[0] ?? null)}
                />
                <span className="upload-symbol">
                  <Plus />
                </span>
                <b>
                  {scamFile ? scamFile.name : "Chọn ảnh chụp hoặc file ghi âm"}
                </b>
                <small>
                  Hỗ trợ ảnh chụp màn hình tin nhắn, văn bản giả mạo, ghi âm
                  cuộc gọi
                </small>
                {scamFile?.type.startsWith("image/") && (
                  <Image
                    unoptimized
                    className="file-preview"
                    src={URL.createObjectURL(scamFile)}
                    alt="Xem trước ảnh tải lên"
                    width={160}
                    height={120}
                  />
                )}
              </label>
              <textarea
                className="scam-textarea"
                rows={3}
                value={scamText}
                onChange={(e) => setScamText(e.target.value)}
                placeholder="Dán nội dung tin nhắn hoặc link nghi ngờ vào đây…"
              />
              <button className="primary-btn" type="submit" disabled={busy}>
                {busy ? <span className="spinner" /> : <Sparkles size={17} />}{" "}
                {busy ? "Đang phân tích…" : "Phân tích cùng AI"}
              </button>
            </form>
            {scamResult && (
              <div className="analysis-result">
                <div className="result-score">
                  <span
                    className={
                      scamResult.risk_score > 60 ? "risk-high" : "risk-low"
                    }
                  >
                    <ShieldAlert size={19} />
                  </span>
                  <div>
                    <b>
                      {scamResult.risk_score}/100 ·{" "}
                      {scamResult.risk_score > 60
                        ? "Cần cảnh giác"
                        : "Ít dấu hiệu rủi ro"}
                    </b>
                    <small>{riskLabel(scamResult.scam_category)}</small>
                  </div>
                </div>
                <p>{scamResult.summary}</p>
                {scamResult.tactics_detected.map((t) => (
                  <div className="tactic-row" key={t.tactic}>
                    <b>{tacticLabel(t.tactic)}</b>
                    <span>{t.evidence}</span>
                  </div>
                ))}
                {Object.entries(scamResult.extracted_entities).map(
                  ([kind, values]) =>
                    values.length > 0 && (
                      <div className="entity-line" key={kind}>
                        <b>
                          {kind === "bank_accounts"
                            ? "Tài khoản"
                            : kind === "phones"
                              ? "Số điện thoại"
                              : "Đường dẫn"}
                        </b>{" "}
                        {values.join(" · ")}
                      </div>
                    ),
                )}
                {scamResult.forensic_analysis && (
                  <div
                    className={`forensic-box${scamResult.forensic_analysis.tampering_suspected ? " tampered" : ""}`}
                  >
                    <div className="forensic-head">
                      <b>
                        Giám định ảnh (ELA):{" "}
                        {scamResult.forensic_analysis.tampering_suspected
                          ? "Phát hiện dấu hiệu chỉnh sửa"
                          : "Chưa thấy bất thường điểm ảnh"}
                      </b>
                      <span>
                        {Math.round(
                          scamResult.forensic_analysis.ela_anomaly_score,
                        )}
                        /100
                      </span>
                    </div>
                    {scamResult.forensic_analysis.software_signature && (
                      <small>
                        Phần mềm chỉnh sửa:{" "}
                        {scamResult.forensic_analysis.software_signature}
                      </small>
                    )}
                    <p>{scamResult.forensic_analysis.forensic_note}</p>
                  </div>
                )}
                {scamResult.advice_for_family && (
                  <div className="family-advice-box">
                    <b>Lời khuyên cho gia đình</b>
                    <p>{scamResult.advice_for_family}</p>
                  </div>
                )}
              </div>
            )}
          </section>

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
        </div>
      )}
      {/* Danh sách người thân liên kết cùng thông tin quyền riêng tư. */}
      {activePage === "family" && (
        <div className="guardian-family-page">
          {protectedMembers.length ? (
            <>
              <section
                className="family-orbit-card"
                aria-label="Vòng tròn gia đình"
              >
                <div className="family-orbit-copy">
                  <span className="eyebrow">GẮN KẾT & AN TOÀN</span>
                  <h2>Vòng tròn gia đình</h2>
                  <p>
                    {protectedMembers.length} người thân đang được kết nối và
                    bảo vệ cùng bạn.
                  </p>
                  <span className="family-orbit-caption">
                    <span /> Kết nối an toàn
                  </span>
                </div>
                <div className="family-orbit" aria-hidden="true">
                  <span className="family-orbit-ring family-orbit-ring-outer" />
                  <span className="family-orbit-ring family-orbit-ring-inner" />
                  <span className="family-orbit-center">
                    <Heart size={22} fill="currentColor" />
                  </span>
                  {protectedMembers.map((member, index) => {
                    const angle = (360 / protectedMembers.length) * index - 90;
                    const initials = member.victim_name
                      .split(" ")
                      .map((part) => part[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <span
                        className="family-orbit-person"
                        key={member.link_id}
                        style={
                          {
                            "--orbit-angle": `${angle}deg`,
                          } as React.CSSProperties
                        }
                      >
                        <span
                          className={`family-orbit-avatar family-orbit-avatar-${index % 5}`}
                        >
                          {initials}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </section>
              {protectedMembers.map((member) => (
                <section
                  className="white-card guardian-member-card"
                  key={member.link_id}
                >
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
              ))}
            </>
          ) : (
            <section className="white-card guardian-member-card">
              <span className="alert-avatar">WT</span>
              <div>
                <h2>Chưa có thành viên được liên kết</h2>
                <p>
                  Khi người thân mời bạn vào Vòng tròn tin cậy, thông tin sẽ
                  hiển thị ở đây.
                </p>
              </div>
            </section>
          )}
          <section className="white-card guardian-add-member-card">
            <div className="guardian-add-head">
              <div>
                <h3>Thêm người thân cần bảo vệ</h3>
                <p>
                  Tạo tài khoản cho bố mẹ hoặc ông bà và tự động kết nối vào
                  Vòng tròn tin cậy.
                </p>
              </div>
              {!addOpen && (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => setAddOpen(true)}
                >
                  Thêm
                </button>
              )}
            </div>
            {addOpen && (
              <form
                className="guardian-add-form"
                onSubmit={submitProtectedMember}
              >
                <label>
                  Họ tên người thân
                  <input
                    required
                    value={victimName}
                    onChange={(e) => setVictimName(e.target.value)}
                    placeholder="Ví dụ: Bà Lan"
                  />
                </label>
                <label>
                  Số điện thoại người thân
                  <input
                    required
                    inputMode="tel"
                    value={victimPhone}
                    onChange={(e) => setVictimPhone(e.target.value)}
                    placeholder="09xxxxxxxx"
                  />
                </label>
                <label>
                  Năm sinh (AI tự điều chỉnh giọng văn bảo vệ)
                  <input
                    required
                    type="number"
                    min={1900}
                    max={2016}
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                  />
                </label>
                <label>
                  Vai trò của bạn với người thân
                  <input
                    required
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    placeholder="Ví dụ: Con trai / Con gái"
                  />
                </label>
                <label>
                  Mật khẩu khởi tạo (tối thiểu 6 ký tự)
                  <input
                    required
                    minLength={6}
                    type="password"
                    value={victimPassword}
                    onChange={(e) => setVictimPassword(e.target.value)}
                    placeholder="Đặt mật khẩu cho người thân đăng nhập"
                  />
                </label>
                <div className="guardian-add-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setAddOpen(false)}
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="primary-btn"
                    disabled={adding}
                  >
                    {adding ? "Đang tạo…" : "Tạo & liên kết"}
                  </button>
                </div>
              </form>
            )}
          </section>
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
            activeSection={profileSection}
            onLogout={logout}
            onSelect={(title) =>
              setProfileSection((curr) => (curr === title ? "" : title))
            }
          />
          {profileSection === "Hồ sơ của tôi" && (
            <div className="profile-detail-card">
              <h4>Thông tin người giám hộ</h4>
              <ul className="profile-detail-list">
                <li>
                  <span>Họ tên</span>
                  <b>{currentUserName}</b>
                </li>
                <li>
                  <span>Vai trò</span>
                  <b>Người thân giám hộ</b>
                </li>
                <li>
                  <span>Đang bảo vệ</span>
                  <b>{protectedMembers.length} người thân</b>
                </li>
                {primaryMember && (
                  <li>
                    <span>Liên kết chính</span>
                    <b>
                      {primaryMember.victim_name} ({primaryMember.relationship})
                    </b>
                  </li>
                )}
              </ul>
            </div>
          )}
          {profileSection === "Bảo mật" && (
            <div className="profile-detail-card">
              <h4>Bảo vệ tài khoản &amp; riêng tư</h4>
              <ul className="profile-policy-list">
                <li>
                  Phiên đăng nhập được bảo vệ bằng JWT theo đúng vai trò Người
                  giám hộ.
                </li>
                <li>
                  Bạn chỉ nhận cảnh báo giao dịch có dấu hiệu bất thường — không
                  truy cập số dư hoặc giao dịch thường ngày của người thân.
                </li>
                <li>
                  Mọi quyết định xác minh đều ghi nhận trạng thái thời gian thực
                  tới ngân hàng và gia đình.
                </li>
              </ul>
            </div>
          )}
          {profileSection === "Chính sách" && (
            <div className="profile-detail-card">
              <h4>Chính sách Waterpeach</h4>
              <ul className="profile-policy-list">
                <li>
                  Thiết kế Privacy-First: tôn trọng sự tự chủ tài chính của
                  người cao tuổi.
                </li>
                <li>
                  Chỉ chia sẻ cảnh báo cần xác minh với thành viên trong Vòng
                  tròn tin cậy đã duyệt.
                </li>
                <li>
                  Dữ liệu cảnh báo được xử lý tự động theo chính sách an toàn
                  ngân hàng.
                </li>
              </ul>
            </div>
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
