"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { fmt, riskLabel, statusText, tacticLabel, verdictMeta } from "../workspace-utils";
import { CountdownBadge } from "../countdown-badge";
import { WorkspaceMobileNav } from "../mobile-nav";
import { LogoutConfirmDialog } from "@/components/shared/logout-confirm-dialog";
import type { Persisted, ScamResult } from "../workspace-types";
import type {
  AccountLookupResponse,
  AddMemberRequest,
  FamilyLink,
  PrivacyAuditEntry,
  PrivacyAuditResponse,
  TransactionDetail,
  TransactionStatus,
  UpdateSettingsRequest,
  UserSearchResponse,
  UserTransactionItem,
  UserTransactionsResponse,
} from "@/types/api";
import { request } from "@/lib/api-client";
import {
  AlertCircle,
  Check,
  House,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Clock3,
  LockKeyhole,
  LogOut,
  Plus,
  Send as SendIcon,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  FileText,
  Sparkles,
  Users,
  UserCircle2,
  Wallet,
  X,
} from "lucide-react";

type WalletOption = {
  id: string;
  name: string;
  code: string;
  provider: string;
  note: string;
};

const WALLET_OPTIONS: WalletOption[] = [
  {
    id: "wp_safe",
    name: "Ví an toàn",
    code: "•••• 0628",
    provider: "Vietcombank",
    note: "Được bảo vệ bởi waterpeach",
  },
  {
    id: "vcb_linked",
    name: "TK liên kết VCB",
    code: "•••• 5678",
    provider: "Vietcombank",
    note: "Tài khoản thanh toán liên kết",
  },
  {
    id: "family_budget",
    name: "Quỹ chi tiêu gia đình",
    code: "•••• 9921",
    provider: "Techcombank",
    note: "Kiểm soát ngưỡng chi tiêu an toàn",
  },
];

type VictimProps = {
  data: Persisted;
  currentUserId: string;
  currentUserName: string;
  profilePage?: boolean;
  profileSection?: string;
  historyPage?: boolean;
  demoAutoAuth?: boolean;
  amount: string;
  setAmount: (v: string) => void;
  account: string;
  setAccount: (v: string) => void;
  recipientName: string;
  setRecipientName: (v: string) => void;
  bank: string;
  setBank: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  inActiveCall: boolean;
  setInActiveCall: (v: boolean) => void;
  busy: boolean;
  submitTransfer: (e: React.FormEvent<HTMLFormElement>) => void;
  topupWallet: (amount: number, source: string) => Promise<boolean>;
  transferError: string;
  lastTransferOutcome: TransactionDetail | null;
  clearTransferFeedback: () => void;
  threshold: number;
  setThreshold: (value: number) => void;
  protect: boolean;
  setProtect: (v: boolean) => void;
  scamText: string;
  setScamText: (v: string) => void;
  scamFile: File | null;
  setScamFile: (v: File | null) => void;
  scamResult: ScamResult | null;
  analyzeScam: (e: React.FormEvent<HTMLFormElement>) => void;
  shareScam: () => void;
  addGuardian: (member: AddMemberRequest) => Promise<void>;
  removeGuardian: (linkId: string) => Promise<void>;
  respondFamilyLink: (linkId: string, accept: boolean) => Promise<void>;
  saveProtectionSettings: (settings: UpdateSettingsRequest) => Promise<void>;
  circleMembers: FamilyLink[];
  toast: (v: string) => void;
  logout: () => void;
};

export function VictimPanel(p: VictimProps) {
  const router = useRouter();
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [auditEntries, setAuditEntries] = useState<PrivacyAuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [memberPhone, setMemberPhone] = useState("");
  const [relationship, setRelationship] = useState("");
  const [phoneSearchHint, setPhoneSearchHint] = useState("");
  async function lookupMemberPhone(rawPhone: string) {
    const cleaned = rawPhone.replace(/\s/g, "");
    if (cleaned.length < 9) {
      setPhoneSearchHint("");
      return;
    }
    try {
      const res = await request<UserSearchResponse>(
        `/users/search?phone=${encodeURIComponent(cleaned)}&victim_id=${encodeURIComponent(p.currentUserId)}`,
        { authRole: "victim" },
      );
      setPhoneSearchHint(res.hint);
      if (res.found && res.user && !memberName.trim()) {
        setMemberName(res.user.name);
      }
    } catch {
      setPhoneSearchHint("");
    }
  }
  const [screen, setScreen] = useState<
    "home" | "transfer" | "topup" | "circle" | "security" | "profile" | "history"
  >(p.profilePage ? "profile" : p.historyPage ? "history" : "home");
  const [selectedWalletId, setSelectedWalletId] = useState<string>("wp_safe");
  const [walletPickerOpen, setWalletPickerOpen] = useState(false);
  const walletDropdownRef = useRef<HTMLDivElement | null>(null);
  const [showScam, setShowScam] = useState(false);
  const [topupReturnScreen, setTopupReturnScreen] = useState<"home" | "transfer">("home");
  const profileSection = p.profileSection ?? "";
  const openTopup = (from: "home" | "transfer") => {
    setTopupReturnScreen(from);
    setScreen("topup");
  };

  useEffect(() => {
    if (!walletPickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setWalletPickerOpen(false);
    };
    const onPointerDown = (event: MouseEvent) => {
      if (
        walletDropdownRef.current &&
        !walletDropdownRef.current.contains(event.target as Node)
      ) {
        setWalletPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [walletPickerOpen]);

  useEffect(() => {
    if (
      screen !== "circle" &&
      !(screen === "profile" && profileSection === "security")
    ) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setAuditLoading(true);
      request<PrivacyAuditResponse>(
        `/family/privacy-audit?victim_id=${encodeURIComponent(p.currentUserId)}&limit=15`,
        { authRole: "victim" },
      )
        .then((res) => {
          if (!cancelled) setAuditEntries(res.entries);
        })
        .catch(() => {
          if (!cancelled) setAuditEntries([]);
        })
        .finally(() => {
          if (!cancelled) setAuditLoading(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [p.currentUserId, p.data.transactions.length, profileSection, screen]);
  const openProfileSection = (section: string) =>
    router.push(`/victim/profile?section=${encodeURIComponent(section)}`);
  const activeWallet =
    WALLET_OPTIONS.find((item) => item.id === selectedWalletId) ?? WALLET_OPTIONS[0];
  const incomingVictimInvites = p.circleMembers.filter(
    (member) => member.status === "invite_victim",
  );
  const circleListMembers = p.circleMembers.filter(
    (member) => member.status !== "invite_victim",
  );
  const activeProtectedCount = p.circleMembers.filter(
    (member) => member.status === "active" || member.status === "unlink_pending",
  ).length;
  const homeTopTransactions = useMemo(() => {
    const priorityRank = (status: TransactionStatus) =>
      status === "cooling_off" ? 0 : status === "blocked" ? 1 : 2;
    return [...p.data.transactions]
      .sort((a, b) => {
        const rankDiff = priorityRank(a.status) - priorityRank(b.status);
        if (rankDiff !== 0) return rankDiff;
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      })
      .slice(0, 5);
  }, [p.data.transactions]);
  return (
    <div className="victim-view">
      <WorkspaceMobileNav
        label="Điều hướng cá nhân"
        activeId={
          screen === "security"
            ? "profile"
            : screen === "history"
              ? "home"
              : screen === "topup"
                ? topupReturnScreen
                : screen
        }
        onSelect={(id) => {
          if (id === "profile") {
            router.push("/victim/profile");
          } else if (p.profilePage || p.historyPage) {
            router.push("/victim");
          } else {
            setScreen(id as typeof screen);
          }
        }}
        items={[
          { id: "home", label: "Tổng quan", icon: House },
          { id: "transfer", label: "Chuyển tiền", icon: SendIcon },
          { id: "circle", label: "Người thân", icon: Users },
          { id: "profile", label: "Hồ sơ", icon: UserCircle2 },
        ]}
      />
      {/* Hồ sơ người dùng, tùy chọn bảo mật và đăng xuất. */}
      {screen === "profile" && !profileSection && (
        <section className="profile-page" aria-labelledby="profile-title">
          <div className="section-row">
            <div>
              <span className="eyebrow">TÀI KHOẢN</span>
              <h2 id="profile-title">Hồ sơ của bác</h2>
              <p>Thông tin tài khoản và phiên đăng nhập</p>
            </div>
          </div>
          <div className="profile-settings-list">
            <button
              type="button"
              onClick={() => openProfileSection("account")}
            >
              <UserCircle2 />
              <span>
                Hồ sơ của tôi<small>Thông tin cá nhân và tài khoản</small>
              </span>
              <ChevronRight />
            </button>
            <button type="button" onClick={() => openProfileSection("security")}>
              <ShieldCheck />
              <span>
                Bảo mật<small>Cài đặt bảo vệ và hạn mức chuyển tiền</small>
              </span>
              <ChevronRight />
            </button>
            <button
              type="button"
              onClick={() => openProfileSection("policy")}
            >
              <FileText />
              <span>
                Chính sách<small>Quyền riêng tư và điều khoản</small>
              </span>
              <ChevronRight />
            </button>
            <button type="button" onClick={() => setLogoutConfirmOpen(true)}>
              <LogOut />
              <span>Đăng xuất</span>
              <ChevronRight />
            </button>
          </div>
        </section>
      )}
      {screen === "profile" && profileSection && profileSection !== "security" && (
        <section className="profile-page profile-subpage" aria-labelledby="victim-profile-subpage-title">
          <button type="button" className="profile-back-button" onClick={() => router.push("/victim/profile")}>
            ‹ Quay lại
          </button>
          <h2 id="victim-profile-subpage-title">
            {profileSection === "account" ? "Hồ sơ của tôi" : "Chính sách"}
          </h2>
          {profileSection === "account" ? (
            <div className="profile-detail-card">
              <h4>Thông tin tài khoản</h4>
              <ul className="profile-detail-list">
                <li><span>Họ tên</span><b>{p.currentUserName}</b></li>
                <li><span>Vai trò</span><b>Người được bảo vệ</b></li>
                <li><span>Người thân tin cậy</span><b>{activeProtectedCount} thành viên</b></li>
                <li><span>Hạn mức tự động bảo vệ</span><b>{fmt(p.threshold)}</b></li>
              </ul>
            </div>
          ) : (
            <div className="profile-detail-card">
              <h4>Chính sách bảo vệ &amp; quyền riêng tư</h4>
              <ul className="profile-policy-list">
                <li>Số dư và giao dịch bình thường của bác luôn được giữ riêng tư tuyệt đối.</li>
                <li>Chỉ những giao dịch có dấu hiệu bất thường mới gửi cảnh báo tới người thân tin cậy.</li>
                <li>Bác có thể bật, tắt hoặc điều chỉnh hạn mức bảo vệ bất cứ lúc nào trong mục Bảo mật.</li>
              </ul>
            </div>
          )}
        </section>
      )}
      {/* Trang tổng quan: số dư, hoạt động gần đây và lối tắt an toàn. */}
      {screen === "home" && (
        <>
          <div className="bank-hero">
            <div className="bank-hero-orbs" aria-hidden="true">
              <div className="hero-orb orb-one" />
              <div className="hero-orb orb-two" />
            </div>
            <div className="bank-hero-top">
              <div className="wallet-select-wrap" ref={walletDropdownRef}>
                <button
                  type="button"
                  className="wallet-trigger"
                  aria-haspopup="listbox"
                  aria-expanded={walletPickerOpen}
                  aria-label="Chọn nguồn ví"
                  onClick={() => setWalletPickerOpen((open) => !open)}
                >
                  <span className="bank-logo">wp</span> {activeWallet.name}{" "}
                  <ChevronDown
                    size={14}
                    className={
                      walletPickerOpen ? "wallet-chevron is-open" : "wallet-chevron"
                    }
                  />
                </button>
                {walletPickerOpen && (
                  <div
                    className="wallet-picker-sheet"
                    role="listbox"
                    aria-label="Chọn nguồn ví"
                  >
                    {WALLET_OPTIONS.map((wallet) => (
                      <button
                        key={wallet.id}
                        type="button"
                        role="option"
                        aria-selected={wallet.id === activeWallet.id}
                        className={`wallet-option ${wallet.id === activeWallet.id ? "is-selected" : ""}`}
                        onClick={() => {
                          setSelectedWalletId(wallet.id);
                          setWalletPickerOpen(false);
                          p.toast(`Đã chuyển sang ${wallet.name} (${wallet.code}).`);
                        }}
                      >
                        <div>
                          <b>{wallet.name}</b>
                          <small>
                            {wallet.provider} · {wallet.code}
                          </small>
                        </div>
                        {wallet.id === activeWallet.id && (
                          <Check size={16} className="wallet-option-check" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span>
                {activeWallet.code} <Wallet size={16} />
              </span>
            </div>
            <div className="balance-label">SỐ DƯ KHẢ DỤNG</div>
            <div className="balance">{fmt(p.data.balance)}</div>
            <div className="bank-hero-bottom">
              <span>
                <ShieldCheck size={15} /> {activeWallet.note}
              </span>
              <span>
                {activeWallet.provider} <span className="bank-symbol">◉</span>
              </span>
            </div>
          </div>
          <div className="quick-actions">
            <button onClick={() => setScreen("transfer")}>
              <span className="quick-icon mint">
                <ArrowUpRight />
              </span>
              <b>Chuyển tiền</b>
            </button>
            <button type="button" onClick={() => openTopup("home")}>
              <span className="quick-icon lavender">
                <Plus />
              </span>
              <b>Nạp tiền</b>
            </button>
            <button onClick={() => setShowScam(!showScam)}>
              <span className="quick-icon peach">
                <ShieldAlert />
              </span>
              <b>Kiểm tra lừa đảo</b>
            </button>
            <button onClick={() => setScreen("circle")}>
              <span className="quick-icon blue">
                <Users />
              </span>
              <b>Người thân</b>
            </button>
          </div>
          {showScam && <ScamCard {...p} close={() => setShowScam(false)} />}
          {p.data.transactions
            .filter((tx) => tx.status === "cooling_off")
            .slice(0, 1)
            .map((tx) => (
              <div className="cooling-banner" key={tx.id}>
                <div className="cooling-banner-top">
                  <b>
                    <ShieldAlert size={16} /> Đang tạm giữ hạ nhiệt ({fmt(tx.amount)})
                  </b>
                  <CountdownBadge expiresAt={tx.coolingOffExpiresAt} />
                </div>
                <p>{tx.reason}</p>
              </div>
            ))}
          <div className="section-row">
            <div>
              <h2>Giao dịch gần đây</h2>
              <p>5 giao dịch cần chú ý &amp; mới nhất</p>
            </div>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                if (p.demoAutoAuth) {
                  setScreen("history");
                } else {
                  router.push("/victim/transactions");
                }
              }}
            >
              Xem tất cả
            </button>
          </div>
          <div className="transaction-list">
            {homeTopTransactions.length === 0 ? (
              <div className="tx-history-empty">
                Chưa có giao dịch nào từ tài khoản của bác.
              </div>
            ) : (
              homeTopTransactions.map((tx) => (
                <div className="transaction-row" key={tx.id}>
                  <div
                    className={`tx-icon ${tx.status === "cooling_off" || tx.status === "blocked" ? "tx-warn" : "tx-safe"}`}
                  >
                    {tx.status === "completed" || tx.status === "released" ? (
                      <ArrowUpRight size={17} />
                    ) : (
                      <Clock3 size={17} />
                    )}
                  </div>
                  <div className="tx-main">
                    <b>{tx.recipient}</b>
                    <small>
                      {tx.created} · {tx.id}
                    </small>
                    {tx.status === "cooling_off" && (
                      <CountdownBadge expiresAt={tx.coolingOffExpiresAt} />
                    )}
                  </div>
                  <div className="tx-amount">
                    <b>-{fmt(tx.amount)}</b>
                    <small className={`status-text ${tx.status}`}>
                      {statusText(tx.status)}
                    </small>
                  </div>
                </div>
              ))
            )}
          </div>
          {incomingVictimInvites.length > 0 && (
            <div className="consent-invite-banner">
              <b>
                <Users size={16} /> {incomingVictimInvites.length} lời mời bảo vệ cần bác xác nhận
              </b>
              {incomingVictimInvites.map((invite) => (
                <div className="consent-request-card" key={invite.link_id}>
                  <div>
                    <b>{invite.guardian_name} ({invite.relationship})</b>
                    <small>SĐT {invite.guardian_phone} muốn đồng hành bảo vệ tài khoản của bác.</small>
                  </div>
                  <div className="consent-actions">
                    <button
                      type="button"
                      className="consent-accept-btn"
                      onClick={() => void p.respondFamilyLink(invite.link_id, true)}
                    >
                      Đồng ý
                    </button>
                    <button
                      type="button"
                      className="consent-reject-btn"
                      onClick={() => void p.respondFamilyLink(invite.link_id, false)}
                    >
                      Từ chối
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="safe-card">
            <span className="safe-icon">
              <ShieldCheck size={20} />
            </span>
            <div>
              <b>Gia đình luôn bên bác</b>
              <p>
                {activeProtectedCount} người thân đang trong Vòng tròn tin cậy
              </p>
            </div>
            <button
              onClick={() => setScreen("circle")}
              aria-label="Xem người thân"
            >
              <ChevronDown size={17} />
            </button>
          </div>
        </>
      )}
      {/* Màn hình lịch sử giao dịch đầy đủ với tìm kiếm, lọc trạng thái và cuộn vô hạn. */}
      {screen === "history" && (
        <VictimHistoryView
          userId={p.currentUserId}
          refreshSignal={p.data.transactions.length}
          onBack={() => {
            if (p.historyPage) {
              router.push("/victim");
            } else {
              setScreen("home");
            }
          }}
        />
      )}
      {/* Màn hình nạp tiền vào ví tiếp nối trực tiếp trong ứng dụng. */}
      {screen === "topup" && (
        <TopupCard
          currentBalance={p.data.balance}
          selectedWallet={activeWallet}
          onSelectWallet={(walletId) => setSelectedWalletId(walletId)}
          backLabel={
            topupReturnScreen === "transfer"
              ? "Quay lại chuyển tiền"
              : "Quay lại tổng quan"
          }
          onBack={() => setScreen(topupReturnScreen)}
          onSubmit={p.topupWallet}
        />
      )}
      {/* Màn hình tạo giao dịch chuyển tiền. */}
      {screen === "transfer" && (
        <TransferCard
          {...p}
          selectedWallet={activeWallet}
          onSelectWallet={(walletId) => setSelectedWalletId(walletId)}
          onOpenTopup={() => openTopup("transfer")}
          onGoHome={() => {
            if (p.historyPage) {
              router.push("/victim");
            } else {
              setScreen("home");
            }
          }}
        />
      )}
      {/* Danh sách người thân tin cậy và thao tác liên kết người thân. */}
      {screen === "circle" && (
        <div className="guardian-family-page victim-trusted-circle">
          <section className="family-orbit-card" aria-label="Vòng tròn tin cậy">
            <div className="family-orbit-copy">
              <span className="eyebrow">GẮN KẾT &amp; AN TOÀN</span>
              <h2>Vòng tròn tin cậy</h2>
              <p>
                {activeProtectedCount} người thân đang kết nối và chỉ nhận cảnh
                báo giao dịch cần kiểm tra.
              </p>
              <span className="family-orbit-caption">
                <span /> Kết nối an toàn
              </span>
            </div>
            <div className="family-orbit" aria-hidden="true">
              <span className="family-orbit-ring family-orbit-ring-outer" />
              <span className="family-orbit-ring family-orbit-ring-inner" />
              <span className="family-orbit-center">
                <ShieldCheck size={22} />
              </span>
              {circleListMembers.map((member, index) => {
                const angle = (360 / circleListMembers.length) * index - 90;
                const initials = member.guardian_name
                  .split(" ")
                  .map((part) => part[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <span
                    className="family-orbit-person"
                    key={member.link_id}
                    style={{ "--orbit-angle": `${angle}deg` } as React.CSSProperties}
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
          <section className="white-card circle-page circle-members-list">
          <div className="section-row">
            <div>
              <h2>Vòng tròn tin cậy</h2>
              <p>Chỉ nhận cảnh báo giao dịch cần kiểm tra</p>
            </div>
          <span className="count-pill">{activeProtectedCount} / 3</span>
          </div>
          {incomingVictimInvites.length > 0 && (
            <div className="consent-invite-banner">
              <b>Lời mời kết nối từ người thân</b>
              {incomingVictimInvites.map((invite) => (
                <div className="consent-request-card" key={invite.link_id}>
                  <div>
                    <b>{invite.guardian_name} · {invite.relationship}</b>
                    <small>SĐT {invite.guardian_phone} · Chỉ xem cảnh báo bất thường</small>
                  </div>
                  <div className="consent-actions">
                    <button
                      type="button"
                      className="consent-accept-btn"
                      onClick={() => void p.respondFamilyLink(invite.link_id, true)}
                    >
                      Đồng ý kết nối
                    </button>
                    <button
                      type="button"
                      className="consent-reject-btn"
                      onClick={() => void p.respondFamilyLink(invite.link_id, false)}
                    >
                      Từ chối
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {circleListMembers.length ? circleListMembers.map((member, i) => (
            <div className="member-row" key={member.link_id}>
              <span className={`member-avatar m${i}`}>
                {member.guardian_name.slice(0, 1)}
              </span>
              <div>
                <b>{member.guardian_name} · {member.relationship}</b>
                <small>
                  {member.status === "invite_guardian"
                    ? "Đang chờ người thân chấp nhận lời mời"
                    : member.status === "unlink_pending"
                      ? "Đang chờ người thân xác nhận gỡ · Vẫn đang bảo vệ"
                      : "Đã liên kết · Chỉ xem cảnh báo"}
                </small>
              </div>
              {member.status === "unlink_pending" ? (
                <span className="link-status-pill is-pending">Chờ xác nhận</span>
              ) : (
                <button
                  type="button"
                  className="remove-btn"
                  onClick={() => void p.removeGuardian(member.link_id)}
                >
                  {member.status === "invite_guardian" ? "Hủy mời" : "Yêu cầu gỡ"}
                </button>
              )}
            </div>
          )) : <div className="ops-empty-state">Chưa có người thân trong vòng tròn tin cậy.</div>}
          <form className="trusted-circle-invite" onSubmit={(event) => { event.preventDefault(); if (!memberName.trim() || !memberPhone.trim() || !relationship.trim()) return; void p.addGuardian({ victim_id: p.currentUserId, guardian_name: memberName.trim(), guardian_phone: memberPhone.replace(/\s/g, ""), relationship: relationship.trim() }).then(() => { setMemberName(""); setMemberPhone(""); setRelationship(""); setPhoneSearchHint(""); }); }}>
            <label>Số điện thoại<input value={memberPhone} onChange={(event) => { setMemberPhone(event.target.value); setPhoneSearchHint(""); }} onBlur={() => void lookupMemberPhone(memberPhone)} inputMode="tel" pattern="0[0-9]{9,10}" required /></label>
            <div className="p1-inline-row">
              <button type="button" className="login-quick-toggle" onClick={() => void lookupMemberPhone(memberPhone)}>Kiểm tra SĐT</button>
              {phoneSearchHint && <small className="p1-search-hint" role="status">{phoneSearchHint}</small>}
            </div>
            <label>Tên người thân<input value={memberName} onChange={(event) => setMemberName(event.target.value)} required /></label>
            <label>Mối quan hệ<input value={relationship} onChange={(event) => setRelationship(event.target.value)} placeholder="Con gái, vợ, anh trai…" required /></label>
            <button className="add-member" type="submit"><Plus size={17} /> Mời người thân</button>
          </form>
          <div className="privacy-box">
            <LockKeyhole size={17} />
            <span>
              <b>Quyền riêng tư của bác</b>
              <small>
                Người thân không xem được số dư hay giao dịch thường ngày.
              </small>
            </span>
          </div>
          <div className="white-card" style={{ marginTop: "0.75rem", padding: "0.9rem" }}>
            <div className="section-row" style={{ marginBottom: "0.4rem" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "0.95rem" }}>
                  Nhật ký minh bạch quyền riêng tư
                </h3>
                <small>
                  Ghi lại chính xác ai đã xem cảnh báo nào và vào lúc nào
                </small>
              </div>
              <ShieldCheck size={17} color="#2b9273" />
            </div>
            {auditLoading ? (
              <small>Đang tải nhật ký…</small>
            ) : auditEntries.length === 0 ? (
              <small>
                Chưa có lượt truy cập cảnh báo nào từ người thân. Số dư của bác luôn được ẩn.
              </small>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.5rem" }}>
                {auditEntries.slice(0, 6).map((entry) => (
                  <li
                    key={entry.audit_id}
                    style={{
                      border: "1px solid rgba(0,0,0,0.08)",
                      borderRadius: "10px",
                      padding: "0.55rem 0.7rem",
                      fontSize: "0.8rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                      <b>
                        {entry.guardian_name} ({entry.relationship})
                      </b>
                      <span>
                        {new Date(entry.created_at).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </span>
                    </div>
                    <div>{entry.action_label}</div>
                    <small style={{ opacity: 0.8 }}>
                      {entry.recipient_name} · {fmt(entry.amount)} · Không lộ số dư
                    </small>
                  </li>
                ))}
              </ul>
            )}
          </div>
          </section>
        </div>
      )}
      {/* Cài đặt bảo vệ giao dịch và ngưỡng cảnh báo. */}
      {((screen === "security" && !p.profilePage) ||
        (screen === "profile" && profileSection === "security")) && (
        <div className="white-card security-page">
          {p.profilePage && (
            <button type="button" className="profile-back-button" onClick={() => router.push("/victim/profile")}>
              ‹ Quay lại
            </button>
          )}
          <div className="section-row">
            <div>
              <h2>Cài đặt bảo vệ</h2>
              <p>Bác có thể thay đổi bất cứ lúc nào</p>
            </div>
            <ShieldCheck color="#2b9273" />
          </div>
          <div className="setting-row">
            <span>
              <b>Chế độ bảo vệ gia đình</b>
              <small>Tạm giữ khoản chuyển có dấu hiệu bất thường</small>
            </span>
            <button
              className={`switch ${p.protect ? "on" : ""}`}
              onClick={() => { const value = !p.protect; p.setProtect(value); void p.saveProtectionSettings({ victim_id: p.currentUserId, sensitive_hours_enabled: value }); }}
            >
              <i />
            </button>
          </div>
          <label className="setting-row threshold-setting">
            <span>
              <b>Hạn mức cần người thân xác minh</b>
              <small>Khoản tiền cao hơn sẽ được kiểm tra thêm</small>
            </span>
            <select
              value={p.threshold}
              onChange={(e) => { const value = Number(e.target.value); p.setThreshold(value); void p.saveProtectionSettings({ victim_id: p.currentUserId, protection_threshold: value }); }}
            >
              <option value="3000000">3 triệu đồng</option>
              <option value="5000000">5 triệu đồng</option>
              <option value="10000000">10 triệu đồng</option>
              <option value="20000000">20 triệu đồng</option>
            </select>
          </label>
          <div className="setting-row">
            <span>
              <b>Giờ cần chú ý</b>
              <small>Thông báo người thân khi giao dịch đêm khuya</small>
            </span>
            <span className="setting-enabled">Đang bật</span>
          </div>
          <div className="privacy-box">
            <LockKeyhole size={17} />
            <span>
              <b>Bác luôn là người quyết định</b>
              <small>
                Gia đình chỉ nhận thông báo để hỗ trợ bác, không thể tự ý xem
                tài khoản.
              </small>
            </span>
          </div>
        </div>
      )}
      <div className="victim-footer">
        <span>◉</span> An toàn hơn khi có gia đình bên cạnh
      </div>
      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        contained
        roleName="Victim"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          p.logout();
          window.location.replace("/login");
        }}
      />
    </div>
  );
}
// Thẻ biểu mẫu chuyển tiền và kết quả kiểm tra giao dịch.
function TransferCard(
  p: VictimProps & {
    selectedWallet: WalletOption;
    onSelectWallet: (walletId: string) => void;
    onOpenTopup: () => void;
    onGoHome: () => void;
  },
) {
  const [lookup, setLookup] = useState<AccountLookupResponse | null>(null);
  const [lookupMessage, setLookupMessage] = useState("");
  async function lookupAccount() {
    if (!p.account.trim() || !p.bank) return;
    try {
      const result = await request<AccountLookupResponse>(
        `/transactions/lookup-account?bank=${encodeURIComponent(p.bank)}&account=${encodeURIComponent(p.account)}&sender_id=${encodeURIComponent(p.currentUserId)}`,
        { authRole: "victim" },
      );
      setLookup(result);
      p.setRecipientName(result.account_holder_name);
      setLookupMessage(result.warning_banner ?? (result.is_familiar_recipient ? "Người nhận đã có trong danh sách quen thuộc." : "Đây là người nhận mới."));
    } catch (error) {
      setLookup(null);
      setLookupMessage(error instanceof Error ? `Chưa tra cứu được người nhận: ${error.message}` : "Chưa tra cứu được người nhận.");
    }
  }
  return (
    <div className="white-card transfer-card">
      <div className="section-row">
        <div>
          <h2>Chuyển tiền an toàn</h2>
          <p>Waterpeach sẽ cùng bác kiểm tra trước khi chuyển</p>
        </div>
        <span className="secure-pill">
          <ShieldCheck size={14} /> Bảo vệ bật
        </span>
      </div>
      <div className="transfer-wallet-bar">
        <label className="field-label transfer-wallet-select">
          Nguồn tiền chuyển
          <select
            value={p.selectedWallet.id}
            onChange={(event) => p.onSelectWallet(event.target.value)}
          >
            {WALLET_OPTIONS.map((wallet) => (
              <option key={wallet.id} value={wallet.id}>
                {wallet.name} ({wallet.code}) · {wallet.provider}
              </option>
            ))}
          </select>
        </label>
        <div className="transfer-balance-row">
          <small>
            Số dư khả dụng: <b>{fmt(p.data.balance)}</b>
          </small>
          <button
            type="button"
            className="transfer-topup-link"
            onClick={p.onOpenTopup}
          >
            + Nạp thêm
          </button>
        </div>
      </div>
      {p.lastTransferOutcome && (
        <div
          className="mobile-app-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              p.clearTransferFeedback();
            }
          }}
        >
          <section
            className={`transfer-result-modal ${p.lastTransferOutcome.status}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="transfer-outcome-title"
          >
            <div className="transfer-result-modal-head">
              <span className={`transfer-result-badge-icon ${p.lastTransferOutcome.status}`}>
                {p.lastTransferOutcome.status === "cooling_off" ? (
                  <Clock3 size={20} />
                ) : p.lastTransferOutcome.status === "blocked" ? (
                  <ShieldAlert size={20} />
                ) : (
                  <ShieldCheck size={20} />
                )}
              </span>
              <div>
                <h3 id="transfer-outcome-title">
                  {p.lastTransferOutcome.status === "cooling_off"
                    ? "Giao dịch đang tạm giữ để xác minh"
                    : p.lastTransferOutcome.status === "blocked"
                      ? "Giao dịch đã bị chặn bảo vệ"
                      : "Chuyển tiền thành công"}
                </h3>
                <small>
                  {p.lastTransferOutcome.recipient_name} · {fmt(p.lastTransferOutcome.amount)}
                </small>
              </div>
              <button
                type="button"
                className="mobile-notif-close"
                aria-label="Đóng thông báo"
                onClick={p.clearTransferFeedback}
              >
                <X size={16} />
              </button>
            </div>
            <p className="transfer-result-modal-copy">
              {p.lastTransferOutcome.ai_analysis.reasoning_for_victim}
            </p>
            {p.lastTransferOutcome.status === "cooling_off" && (
              <CountdownBadge expiresAt={p.lastTransferOutcome.cooling_off_expires_at} />
            )}
            <div className="transfer-result-actions">
              <button type="button" className="secondary-btn" onClick={p.onGoHome}>
                Về lịch sử giao dịch
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={p.clearTransferFeedback}
              >
                Đóng thông báo
              </button>
            </div>
          </section>
        </div>
      )}
      <form onSubmit={p.submitTransfer}>
        {p.transferError && (
          <div className="transfer-error-banner" role="alert">
            <AlertCircle size={16} />
            <span>{p.transferError}</span>
          </div>
        )}
        <label className="field-label">
          Tài khoản người nhận
          <input
            required
            minLength={4}
            maxLength={32}
            value={p.account}
            onChange={(e) => {
              p.setAccount(e.target.value);
              p.setRecipientName("");
              setLookup(null);
              setLookupMessage("");
              if (p.transferError) p.clearTransferFeedback();
            }}
            placeholder="Nhập số tài khoản (từ 4 số trở lên)"
            inputMode="numeric"
          />
          <small>Nhập ít nhất 4 chữ số tài khoản ngân hàng nhận</small>
          <button type="button" className="login-quick-toggle" onClick={() => void lookupAccount()}>Tra cứu người nhận</button>
          {lookupMessage && <small role="status">{lookupMessage}{lookup ? ` · ${lookup.account_holder_name}` : ""}</small>}
        </label>
        <label className="field-label">
          Ngân hàng nhận
          <select
            required
            value={p.bank}
            onChange={(event) => {
              p.setBank(event.target.value);
              if (p.transferError) p.clearTransferFeedback();
            }}
          >
            <option value="" disabled>
              Chọn ngân hàng
            </option>
            <option>Vietcombank</option>
            <option>Techcombank</option>
            <option>MB Bank</option>
            <option>Ngân hàng khác</option>
          </select>
        </label>
        <label className="field-label">
          Số tiền
          <input
            required
            value={p.amount}
            onChange={(e) => {
              p.setAmount(e.target.value.replace(/[^\d]/g, ""));
              if (p.transferError) p.clearTransferFeedback();
            }}
            placeholder="0 ₫"
            inputMode="numeric"
          />
          <small>
            {p.amount ? fmt(Number(p.amount)) : "Tối thiểu 10.000 ₫"}
          </small>
        </label>
        <label className="field-label">
          Nội dung chuyển khoản
          <textarea
            value={p.note}
            onChange={(e) => p.setNote(e.target.value)}
            placeholder="Bác chuyển tiền cho việc gì?"
            rows={2}
          />
        </label>
        <label className="remember-option transfer-call-check">
          <input
            type="checkbox"
            checked={p.inActiveCall}
            onChange={(e) => p.setInActiveCall(e.target.checked)}
          />
          <span>Đang nghe điện thoại trong lúc chuyển</span>
        </label>
        <div className="transfer-tip">
          <Shield size={17} />
          <span>
            <b>Bác cứ bình tĩnh, chúng tôi sẽ kiểm tra giúp.</b>
            <small>
              Nếu thấy bất thường, giao dịch sẽ tạm giữ để người thân xác minh.
            </small>
          </span>
        </div>
        <button className="primary-btn" type="submit" disabled={p.busy}>
          {p.busy ? <span className="spinner" /> : <ShieldCheck size={18} />}{" "}
          {p.busy ? "Đang kiểm tra giao dịch…" : "Kiểm tra & tiếp tục"}
        </button>
      </form>
    </div>
  );
}
// Thẻ kiểm tra nội dung đáng ngờ bằng văn bản hoặc tệp đính kèm.
function ScamCard(p: VictimProps & { close: () => void }) {
  return (
    <div className="white-card scam-card">
      <div className="section-row">
        <div>
          <span className="eyebrow">KIỂM TRA CÙNG AI</span>
          <h2>Tin nhắn này có an toàn không?</h2>
        </div>
        <button className="icon-btn light-icon" onClick={p.close}>
          <X size={18} />
        </button>
      </div>
      <p className="muted">Gửi ảnh chụp hoặc dán tin nhắn bác đang lo lắng.</p>
      <form onSubmit={p.analyzeScam}>
        <label className="upload-area">
          <input
            type="file"
            accept="image/*,audio/*"
            onChange={(e) => p.setScamFile(e.target.files?.[0] ?? null)}
          />
          <span className="upload-symbol">
            <Plus />
          </span>
          <b>{p.scamFile ? p.scamFile.name : "Chọn ảnh hoặc bản ghi âm"}</b>
          <small>Ảnh chụp màn hình, SMS hoặc Zalo</small>
          {p.scamFile?.type.startsWith("image/") && (
            <Image
              unoptimized
              className="file-preview"
              src={URL.createObjectURL(p.scamFile)}
              alt="Xem trước ảnh tải lên"
              width={160}
              height={120}
            />
          )}
        </label>
        <textarea
          className="scam-textarea"
          rows={3}
          value={p.scamText}
          onChange={(e) => p.setScamText(e.target.value)}
          placeholder="Dán nội dung tin nhắn đáng ngờ vào đây…"
        />
        <button className="primary-btn" disabled={p.busy}>
          {p.busy ? <span className="spinner" /> : <Sparkles size={17} />}{" "}
          {p.busy ? "Đang phân tích…" : "Kiểm tra tin nhắn"}
        </button>
      </form>
      {p.scamResult && (() => {
        const vMeta = verdictMeta(p.scamResult.verdict);
        return (
        <div className="analysis-result">
          <div className="result-score">
            <span
              className={
                p.scamResult.risk_score > 60 ? "risk-high" : "risk-low"
              }
            >
              <ShieldAlert size={19} />
            </span>
            <div>
              <div className="result-score-head">
                <b>
                  {p.scamResult.risk_score}/100 ·{" "}
                  {p.scamResult.risk_score > 60
                    ? "Cần cảnh giác"
                    : "Ít dấu hiệu rủi ro"}
                </b>
                <span className={`verdict-pill is-${vMeta.tone}`}>
                  {vMeta.label}
                </span>
              </div>
              <small>{riskLabel(p.scamResult.scam_category)}</small>
            </div>
          </div>
          <p>{p.scamResult.summary}</p>
          {p.scamResult.tactics_detected.map((t) => (
            <div className="tactic-row" key={t.tactic}>
              <b>{tacticLabel(t.tactic)}</b>
              <span>{t.evidence}</span>
            </div>
          ))}
          {Object.entries(p.scamResult.extracted_entities).map(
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
          {p.scamResult.forensic_analysis && (
            <div
              className={`forensic-box${p.scamResult.forensic_analysis.tampering_suspected ? " tampered" : ""}`}
            >
              <div className="forensic-head">
                <b>
                  Giám định ảnh (ELA):{" "}
                  {p.scamResult.forensic_analysis.tampering_suspected
                    ? "Phát hiện dấu hiệu chỉnh sửa"
                    : "Chưa thấy bất thường điểm ảnh"}
                </b>
                <span>
                  {Math.round(p.scamResult.forensic_analysis.ela_anomaly_score)}/100
                </span>
              </div>
              {p.scamResult.forensic_analysis.software_signature && (
                <small>
                  Phần mềm chỉnh sửa: {p.scamResult.forensic_analysis.software_signature}
                </small>
              )}
              <p>{p.scamResult.forensic_analysis.forensic_note}</p>
            </div>
          )}
          {p.scamResult.advice_for_family && (
            <div className="family-advice-box">
              <b>Lời khuyên cho gia đình</b>
              <p>{p.scamResult.advice_for_family}</p>
            </div>
          )}
          <button className="secondary-btn full-btn" onClick={p.shareScam}>
            <Send size={15} /> Gửi cảnh báo cho gia đình
          </button>
        </div>
        );
      })()}
    </div>
  );
}

const HISTORY_PAGE_SIZE = 8;

const HISTORY_STATUS_FILTERS: Array<{
  value: "all" | TransactionStatus;
  label: string;
}> = [
  { value: "all", label: "Tất cả" },
  { value: "cooling_off", label: "Chờ xác minh" },
  { value: "blocked", label: "Đã chặn" },
  { value: "completed", label: "Hoàn tất" },
  { value: "released", label: "Đã giải ngân" },
];

function formatHistoryTimestamp(value: string): string {
  const date = new Date(value);
  const datePart = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  return `${datePart} · ${timePart}`;
}

function VictimHistoryView({
  userId,
  refreshSignal,
  onBack,
}: {
  userId: string;
  refreshSignal: number;
  onBack: () => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TransactionStatus>("all");
  const [items, setItems] = useState<UserTransactionItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const fetchSeqRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const seq = ++fetchSeqRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setErrorMsg("");

      const params = new URLSearchParams({
        limit: String(HISTORY_PAGE_SIZE),
        offset: String(offset),
      });
      if (statusFilter !== "all") {
        params.set("status", statusFilter);
      }
      if (debouncedQuery) {
        params.set("q", debouncedQuery);
      }

      try {
        const res = await request<UserTransactionsResponse>(
          `/users/${encodeURIComponent(userId)}/transactions?${params.toString()}`,
          { authRole: "victim" },
        );
        if (seq !== fetchSeqRef.current) return;
        setItems((prev) => {
          if (!append) return res.items;
          const existing = new Set(prev.map((row) => row.tx_id));
          return [
            ...prev,
            ...res.items.filter((row) => !existing.has(row.tx_id)),
          ];
        });
        setTotalCount(res.total_count);
        setHasMore(res.has_more);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Không thể tải lịch sử giao dịch.",
        );
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedQuery, statusFilter, userId],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchPage(0, false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchPage, refreshSignal, retryToken]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loading || loadingMore || errorMsg) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchPage(items.length, true);
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [errorMsg, fetchPage, hasMore, items.length, loading, loadingMore]);

  return (
    <section
      className="white-card victim-history-page"
      aria-labelledby="victim-history-title"
    >
      <button
        type="button"
        className="profile-back-button"
        onClick={onBack}
      >
        ‹ Quay lại
      </button>
      <div className="section-row">
        <div>
          <span className="eyebrow">SỔ GIAO DỊCH</span>
          <h2 id="victim-history-title">Lịch sử giao dịch</h2>
          <p>
            {loading && items.length === 0
              ? "Đang tải giao dịch của riêng bác…"
              : `Tổng cộng ${totalCount} giao dịch của riêng bác`}
          </p>
        </div>
      </div>
      <input
        type="search"
        className="search-input history-search"
        placeholder="Tìm người nhận, STK, ngân hàng hoặc mã GD…"
        aria-label="Tìm kiếm lịch sử giao dịch"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />
      <div
        className="history-filter-chips"
        role="tablist"
        aria-label="Lọc theo trạng thái giao dịch"
      >
        {HISTORY_STATUS_FILTERS.map((chip) => (
          <button
            key={chip.value}
            type="button"
            role="tab"
            aria-selected={statusFilter === chip.value}
            className={`history-filter-chip ${statusFilter === chip.value ? "is-active" : ""}`}
            onClick={() => setStatusFilter(chip.value)}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {errorMsg && (
        <div className="transfer-error-banner" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
          <button
            type="button"
            className="text-btn"
            onClick={() => setRetryToken((count) => count + 1)}
          >
            Thử lại
          </button>
        </div>
      )}
      <div className="transaction-list">
        {!loading && items.length === 0 && !errorMsg ? (
          <div className="tx-history-empty">
            Không tìm thấy giao dịch phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          items.map((tx) => (
            <div className="transaction-row" key={tx.tx_id}>
              <div
                className={`tx-icon ${tx.status === "cooling_off" || tx.status === "blocked" ? "tx-warn" : "tx-safe"}`}
              >
                {tx.status === "completed" || tx.status === "released" ? (
                  <ArrowUpRight size={17} />
                ) : (
                  <Clock3 size={17} />
                )}
              </div>
              <div className="tx-main">
                <b>{tx.recipient_name}</b>
                <small>
                  {formatHistoryTimestamp(tx.created_at)} · {tx.tx_id}
                </small>
                {(tx.recipient_bank || tx.recipient_account) && (
                  <small className="tx-history-meta-sub">
                    {tx.recipient_bank ? `${tx.recipient_bank} · ` : ""}
                    {tx.recipient_account}
                  </small>
                )}
                {tx.status === "cooling_off" && (
                  <CountdownBadge expiresAt={tx.cooling_off_expires_at} />
                )}
              </div>
              <div className="tx-amount">
                <b>-{fmt(tx.amount)}</b>
                <small className={`status-text ${tx.status}`}>
                  {statusText(tx.status)}
                </small>
              </div>
            </div>
          ))
        )}
      </div>
      <div ref={sentinelRef} className="tx-history-sentinel" aria-hidden="true" />
      {(loading || loadingMore) && (
        <div className="tx-history-status-note" role="status">
          <span className="spinner" /> Đang tải thêm giao dịch…
        </div>
      )}
      {!loading && !loadingMore && hasMore && (
        <button
          type="button"
          className="secondary-btn full-btn tx-history-more-btn"
          onClick={() => void fetchPage(items.length, true)}
        >
          Tải thêm giao dịch
        </button>
      )}
      {!loading && !hasMore && items.length > 0 && (
        <div className="tx-history-status-note">
          Đã hiển thị toàn bộ {totalCount} giao dịch
        </div>
      )}
    </section>
  );
}

const TOPUP_PRESETS = [5_000_000, 10_000_000, 50_000_000, 100_000_000];
const TOPUP_SOURCES = [
  "Vietcombank •••• 5678",
  "Techcombank •••• 9921",
  "Thẻ ATM nội địa NAPAS",
];

function TopupCard({
  currentBalance,
  selectedWallet,
  onSelectWallet,
  backLabel,
  onBack,
  onSubmit,
}: {
  currentBalance: number;
  selectedWallet: WalletOption;
  onSelectWallet: (walletId: string) => void;
  backLabel: string;
  onBack: () => void;
  onSubmit: (amount: number, source: string) => Promise<boolean>;
}) {
  const [rawAmount, setRawAmount] = useState("10000000");
  const [source, setSource] = useState(TOPUP_SOURCES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const numericAmount = Number(rawAmount.replace(/\D/g, "")) || 0;
  const isValidAmount = numericAmount >= 10_000 && numericAmount <= 500_000_000;
  const projectedBalance = isValidAmount
    ? currentBalance + numericAmount
    : currentBalance;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!isValidAmount) {
      setErrorMsg("Số tiền nạp phải từ 10.000 ₫ đến 500.000.000 ₫.");
      return;
    }
    setSubmitting(true);
    setErrorMsg("");
    const ok = await onSubmit(numericAmount, source);
    setSubmitting(false);
    if (ok) {
      onBack();
    } else {
      setErrorMsg("Không thể nạp tiền lúc này, vui lòng thử lại.");
    }
  }

  return (
    <div className="white-card transfer-card topup-card">
      <button
        type="button"
        className="profile-back-button"
        disabled={submitting}
        onClick={onBack}
      >
        ‹ {backLabel}
      </button>
      <div className="section-row">
        <div>
          <h2>Nạp tiền vào ví</h2>
          <p>Bổ sung số dư tức thì từ ngân hàng liên kết</p>
        </div>
        <span className="secure-pill">
          <ShieldCheck size={14} /> Liên kết an toàn
        </span>
      </div>
      <div className="transfer-wallet-bar">
        <label className="field-label transfer-wallet-select">
          Ví nhận tiền
          <select
            value={selectedWallet.id}
            disabled={submitting}
            onChange={(event) => onSelectWallet(event.target.value)}
          >
            {WALLET_OPTIONS.map((wallet) => (
              <option key={wallet.id} value={wallet.id}>
                {wallet.name} ({wallet.code}) · {wallet.provider}
              </option>
            ))}
          </select>
        </label>
        <small>
          Số dư khả dụng hiện tại: <b>{fmt(currentBalance)}</b>
        </small>
      </div>
      <form onSubmit={handleSubmit}>
        {errorMsg && (
          <div className="transfer-error-banner" role="alert">
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}
        <label className="field-label">
          Nguồn ngân hàng liên kết
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            disabled={submitting}
          >
            {TOPUP_SOURCES.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Số tiền cần nạp
          <input
            type="text"
            inputMode="numeric"
            required
            disabled={submitting}
            value={rawAmount}
            onChange={(e) => {
              setRawAmount(e.target.value.replace(/[^\d]/g, ""));
              if (errorMsg) setErrorMsg("");
            }}
            placeholder="0 ₫"
          />
          <small>
            {numericAmount > 0
              ? fmt(numericAmount)
              : "Tối thiểu 10.000 ₫ · Tối đa 500.000.000 ₫"}
          </small>
        </label>
        <div className="topup-presets" role="group" aria-label="Chọn nhanh mệnh giá">
          {TOPUP_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={submitting}
              className={`topup-preset-chip ${numericAmount === preset ? "is-active" : ""}`}
              onClick={() => {
                setRawAmount(String(preset));
                if (errorMsg) setErrorMsg("");
              }}
            >
              +{fmt(preset)}
            </button>
          ))}
        </div>
        <div className="transfer-tip">
          <ShieldCheck size={17} />
          <span>
            <b>Miễn phí nạp tiền 24/7 qua ngân hàng liên kết.</b>
            <small>
              Số dư dự kiến sau khi nạp: <b>{fmt(projectedBalance)}</b>
            </small>
          </span>
        </div>
        <button className="primary-btn" type="submit" disabled={submitting}>
          {submitting ? <span className="spinner" /> : <Plus size={18} />}{" "}
          {submitting ? "Đang nạp tiền vào ví…" : "Xác nhận nạp tiền"}
        </button>
      </form>
    </div>
  );
}
