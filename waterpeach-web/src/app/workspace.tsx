"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  UserProfile,
  TrustedCircleResponse,
  GuardianAlertsResponse,
  SafetyFeedResponse,
  IncidentQueueResponse,
  IncidentBrief,
  TransactionDetail,
} from "@/types/api";
import { FraudOpsWorkspace } from "@/app/(workspace)/fraud-ops/fraud-ops-workspace";
import { request } from "@/lib/api-client";
import Image from "next/image";
import Link from "next/link";
import {
  House,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  FileSearch,
  LockKeyhole,
  KeyRound,
  LogOut,
  MessageCircle,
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

type Role = "victim" | "guardian" | "fraud_ops";
type GuardianPage = "alerts" | "feed" | "family" | "profile";
type Decision = "flag_scam" | "approve_safe" | "hold_verify";
type TxStatus = "cooling_off" | "blocked" | "released" | "completed";
export type Tx = {
  id: string;
  recipient: string;
  account: string;
  bank: string;
  amount: number;
  note: string;
  score: number;
  risk: string;
  status: TxStatus;
  decision: Decision | "pending";
  created: string;
  reason: string;
};
type ScamResult = {
  risk_score: number;
  verdict: string;
  scam_category: string;
  summary: string;
  tactics_detected: { tactic: string; evidence: string }[];
  extracted_entities: {
    bank_accounts: string[];
    phones: string[];
    urls: string[];
  };
  advice_for_family?: string;
};
export type Persisted = {
  transactions: Tx[];
  balance: number;
  guardians: string[];
  blacklist: string[];
  feed: string[];
};

const seed: Persisted = {
  transactions: [
    {
      id: "TX-8249",
      recipient: "Nguyễn Văn A",
      account: "1903 •••• 9999",
      bank: "Techcombank",
      amount: 25000000,
      note: "Nộp tiền tạm giữ xác minh hồ sơ",
      score: 94,
      risk: "CRITICAL",
      status: "cooling_off",
      decision: "pending",
      created: "10:42",
      reason:
        "Nội dung giống kịch bản giả danh công an, yêu cầu chuyển tiền xác minh.",
    },
  ],
  balance: 85000000,
  guardians: ["Anh Nam · Con trai", "Chị Lan · Con gái"],
  blacklist: [],
  feed: [
    "Cảnh báo giả danh công an: không chuyển tiền để xác minh hồ sơ.",
    "Tin nhắn giao hàng yêu cầu đóng phí qua đường dẫn lạ.",
  ],
};
const fmt = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "₫";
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

export function Workspace({
  role,
  guardianPage,
}: {
  role: Role;
  guardianPage?: GuardianPage;
}) {
  const [data, setData] = useState<Persisted>(seed);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState("");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("");
  const [bank, setBank] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [scamText, setScamText] = useState("");
  const [scamFile, setScamFile] = useState<File | null>(null);
  const [scamResult, setScamResult] = useState<ScamResult | null>(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [copied, setCopied] = useState(false);
  const [threshold, setThreshold] = useState(5000000);
  const [protect, setProtect] = useState(true);
  const [apiConnected, setApiConnected] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const raw = localStorage.getItem("waterpeach-demo");
        if (raw) setData(JSON.parse(raw) as Persisted);
      } catch {
        /* use seed */
      }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const load = async () => {
      try {
        if (role === "victim") {
          const [profile, circle, feed] = await Promise.all([
            request<UserProfile>("/users/usr_minh_01/profile"),
            request<TrustedCircleResponse>(
              "/family/trusted-circle?victim_id=usr_minh_01",
            ),
            request<SafetyFeedResponse>(
              "/family/safety-feed?family_member_id=usr_minh_01",
            ),
          ]);
          if (cancelled) return;
          setData((current) => ({
            ...current,
            balance: profile.balance,
            guardians: circle.members.map(
              (m) => `${m.guardian_name} · ${m.relationship}`,
            ),
            feed: feed.items.map((item) => item.summary),
            transactions: profile.recent_transactions.map((tx) => ({
              id: tx.tx_id,
              recipient: tx.recipient_name,
              account: "—",
              bank: "",
              amount: tx.amount,
              note: "",
              score: 0,
              risk: "LOW",
              status:
                tx.status === "cooling_off" ||
                tx.status === "blocked" ||
                tx.status === "released"
                  ? tx.status
                  : "completed",
              decision: "pending",
              created: new Date(tx.created_at).toLocaleTimeString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit",
              }),
              reason: "Giao dịch từ tài khoản của bạn.",
            })),
          }));
          setThreshold(profile.protection_threshold);
          setProtect(profile.sensitive_hours_enabled);
        } else if (role === "guardian") {
          const [alerts, feed] = await Promise.all([
            request<GuardianAlertsResponse>(
              "/guardian/alerts?guardian_id=usr_nam_02",
            ),
            request<SafetyFeedResponse>(
              "/family/safety-feed?family_member_id=usr_nam_02",
            ),
          ]);
          if (cancelled) return;
          setData((current) => ({
            ...current,
            transactions: alerts.alerts.map((tx) => ({
              id: tx.tx_id,
              recipient: tx.recipient_name,
              account: tx.recipient_account,
              bank: tx.recipient_bank,
              amount: tx.amount,
              note: "",
              score: tx.ai_risk_score,
              risk: tx.risk_level,
              status:
                tx.status === "cooling_off" ||
                tx.status === "blocked" ||
                tx.status === "released"
                  ? tx.status
                  : "completed",
              decision:
                tx.guardian_decision === "pending"
                  ? "pending"
                  : tx.guardian_decision,
              created: new Date(tx.created_at).toLocaleTimeString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit",
              }),
              reason: tx.reasoning_for_guardian,
            })),
            feed: feed.items.map((item) => item.summary),
          }));
        } else {
          const queue = await request<IncidentQueueResponse>("/ops/incidents");
          if (cancelled) return;
          setData((current) => ({
            ...current,
            transactions: queue.incidents.map((tx) => ({
              id: tx.tx_id,
              recipient: tx.recipient_name,
              account: tx.recipient_account,
              bank: "",
              amount: tx.amount,
              note: "",
              score: tx.ai_risk_score,
              risk: tx.priority_badge,
              status:
                tx.status === "cooling_off" ||
                tx.status === "blocked" ||
                tx.status === "released"
                  ? tx.status
                  : "completed",
              decision:
                tx.guardian_decision === "pending"
                  ? "pending"
                  : tx.guardian_decision,
              created: new Date(tx.created_at).toLocaleTimeString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit",
              }),
              reason: "Đang tải tóm tắt vụ việc.",
            })),
          }));
          await Promise.all(
            queue.incidents
              .slice(0, 1)
              .map((incident) =>
                request<IncidentBrief>(
                  `/ops/incidents/${incident.tx_id}/brief`,
                ),
              ),
          );
        }
        if (!cancelled) setApiConnected(true);
      } catch {
        if (!cancelled) setApiConnected(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [ready, role]);
  useEffect(() => {
    if (ready) localStorage.setItem("waterpeach-demo", JSON.stringify(data));
  }, [data, ready]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const selectedTx =
    data.transactions.find((tx) => tx.id === selected) ?? data.transactions[0];
  const visibleIncidents = useMemo(
    () =>
      data.transactions
        .filter(
          (tx) =>
            (filter === "all" ||
              (filter === "active"
                ? tx.status === "cooling_off" || tx.status === "blocked"
                : tx.status === "released" || tx.status === "completed")) &&
            `${tx.id} ${tx.recipient} ${tx.account}`
              .toLowerCase()
              .includes(query.toLowerCase()),
        )
        .sort((a, b) => b.score - a.score),
    [data.transactions, filter, query],
  );

  function update(next: Persisted) {
    setData(next);
  }
  function resetDemo() {
    update(seed);
    setScamResult(null);
    setToast("Đã khôi phục dữ liệu demo ban đầu.");
  }
  async function submitTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount.replace(/\D/g, ""));
    if (!account.trim() || !bank || value < 10000) {
      setToast("Vui lòng kiểm tra số tài khoản và số tiền.");
      return;
    }
    setBusy(true);
    let score =
      value >= threshold || /công an|xác minh|khẩn|phí|bảo mật/i.test(note)
        ? 88
        : 24;
    let reason =
      score > 60
        ? "Khoản tiền vượt hạn mức bảo vệ hoặc nội dung có dấu hiệu gây áp lực. Người thân sẽ kiểm tra giúp bác."
        : "Giao dịch có vẻ bình thường. Bác hãy kiểm tra lại tên người nhận trước khi xác nhận.";
    let status: TxStatus = score > 60 && protect ? "cooling_off" : "completed";
    try {
      const result = await request<{
        risk_score: number;
        risk_level: string;
        reasoning_for_victim: string;
        recommended_status: string;
      }>("/ai/analyze-tx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: value,
          recipient_name: "Người nhận mới",
          recipient_account: account,
          recipient_bank: bank,
          transfer_note: note,
          persona_context: {
            victim_age_group: "55_plus_senior",
            guardian_relationship: "child_of_victim",
          },
          relationship_context: {
            prior_tx_count: 0,
            protection_threshold: threshold,
            blacklist_hit: data.blacklist.includes(account),
          },
          velocity_context: {
            tx_count_15m: 1,
            cumulative_unfamiliar_amount_60m: value,
            seconds_since_last_tx: null,
            is_sensitive_hours: false,
          },
          telemetry_context: {
            in_active_call: false,
            is_copy_pasted_account: true,
          },
        }),
      });
      score = result.risk_score;
      reason = result.reasoning_for_victim;
      status =
        result.recommended_status === "cooling_off" && protect
          ? "cooling_off"
          : "completed";
    } catch {
      /* Local adapter keeps the demo usable when API is unavailable. */
    }
    const tx: Tx = {
      id: `TX-${Math.floor(1000 + Math.random() * 9000)}`,
      recipient: "Người nhận mới",
      account:
        account.length > 8
          ? `${account.slice(0, 4)} •••• ${account.slice(-4)}`
          : account,
      bank,
      amount: value,
      note,
      score,
      risk:
        score > 85
          ? "CRITICAL"
          : score > 60
            ? "HIGH"
            : score > 35
              ? "MEDIUM"
              : "LOW",
      status,
      decision: "pending",
      created: new Date().toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      reason,
    };
    try {
      const created = await request<TransactionDetail>(
        "/transactions/transfer",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sender_id: "usr_minh_01",
            recipient_name: "Người nhận mới",
            recipient_account: account,
            recipient_bank: bank,
            amount: value,
            transfer_note: note,
            in_active_call: false,
            is_copy_pasted_account: true,
          }),
        },
      );
      tx.id = created.tx_id;
      tx.recipient = created.recipient_name;
      tx.account = created.recipient_account;
      tx.bank = created.recipient_bank;
      tx.score = created.ai_risk_score;
      tx.risk = created.ai_analysis.risk_level;
      tx.status = created.status;
      tx.reason = created.ai_analysis.reasoning_for_victim;
      setApiConnected(true);
    } catch {
      /* Keep the local demo available when the API is offline. */
    }
    update({
      ...data,
      transactions: [tx, ...data.transactions],
      balance: status === "completed" ? data.balance - value : data.balance,
    });
    setSelected(tx.id);
    setAmount("");
    setAccount("");
    setBank("");
    setNote("");
    setBusy(false);
    setToast(
      status === "cooling_off"
        ? "Giao dịch đang tạm giữ. Người thân đã nhận cảnh báo."
        : "Đã ghi nhận giao dịch an toàn.",
    );
  }
  async function decide(tx: Tx, decision: Decision) {
    const status: TxStatus =
      decision === "flag_scam"
        ? "blocked"
        : decision === "approve_safe"
          ? "released"
          : "cooling_off";
    update({
      ...data,
      transactions: data.transactions.map((item) =>
        item.id === tx.id ? { ...item, decision, status } : item,
      ),
      feed:
        decision === "flag_scam"
          ? [
              `Gia đình đã báo giao dịch ${tx.id} có dấu hiệu lừa đảo.`,
              ...data.feed,
            ]
          : data.feed,
    });
    try {
      await request(`/guardian/transactions/${tx.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardian_id: "usr_nam_02",
          decision,
          note: "Đã xác minh với người thân.",
        }),
      });
    } catch {
      /* Local adapter */
    }
    setToast(
      decision === "flag_scam"
        ? "Đã chặn giao dịch và chuyển vụ việc tới Fraud Ops."
        : decision === "approve_safe"
          ? "Đã xác nhận an toàn, giao dịch được mở khóa."
          : "Đã gia hạn thời gian giữ để xác minh thêm.",
    );
  }
  async function analyzeScam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scamText.trim() && !scamFile) {
      setToast("Thêm nội dung hoặc chọn ảnh để kiểm tra.");
      return;
    }
    setBusy(true);
    let result: ScamResult;
    try {
      if (scamFile) {
        const form = new FormData();
        form.append("submitted_by", "usr_minh_01");
        form.append("raw_text", scamText);
        form.append("share_to_family", "true");
        form.append("file", scamFile);
        result = await request<ScamResult>("/scam-check/analyze", {
          method: "POST",
          body: form,
        });
      } else {
        const form = new FormData();
        form.append("submitted_by", "usr_minh_01");
        form.append("raw_text", scamText);
        form.append("share_to_family", "true");
        result = await request<ScamResult>("/scam-check/analyze", {
          method: "POST",
          body: form,
        });
      }
    } catch {
      const high =
        /công an|chuyển tiền|mật khẩu|xác minh|khẩn|đường link/i.test(
          scamText,
        ) || !!scamFile;
      result = {
        risk_score: high ? 91 : 18,
        verdict: high ? "HIGH_RISK_SCAM" : "SAFE",
        scam_category: high ? "FAKE_AUTHORITY_OR_URGENCY" : "UNCLASSIFIED",
        summary: high
          ? "Nội dung có dấu hiệu tạo áp lực, yêu cầu chuyển tiền hoặc cung cấp thông tin. Hãy xác minh qua số điện thoại quen thuộc."
          : "Chưa thấy dấu hiệu lừa đảo rõ ràng trong nội dung đã gửi.",
        tactics_detected: high
          ? [
              {
                tactic: "URGENCY",
                evidence: "Yêu cầu xử lý gấp hoặc xác minh ngay.",
              },
            ]
          : [],
        extracted_entities: {
          bank_accounts: [...scamText.matchAll(/\b\d{10,16}\b/g)].map(
            (m) => m[0],
          ),
          phones: [...scamText.matchAll(/\b0\d{9,10}\b/g)].map((m) => m[0]),
          urls: [...scamText.matchAll(/https?:\/\/\S+/g)].map((m) => m[0]),
        },
        advice_for_family:
          "Không chuyển tiền, không đọc mã OTP và gọi lại người thân qua số đã lưu.",
      };
    }
    setScamResult(result);
    setBusy(false);
  }
  function shareScam() {
    if (!scamResult) return;
    update({
      ...data,
      feed: [
        `Scam Check ${scamResult.risk_score}/100: ${scamResult.summary}`,
        ...data.feed,
      ],
    });
    setToast("Đã gửi cảnh báo đến gia đình và Threat Intelligence demo.");
  }
  function addGuardian() {
    if (data.guardians.length >= 3) {
      setToast("Vòng tròn tin cậy hỗ trợ tối đa 3 người giám hộ.");
      return;
    }
    update({
      ...data,
      guardians: [
        ...data.guardians,
        `Người thân ${data.guardians.length + 1} · Chờ liên kết`,
      ],
    });
    setToast("Đã gửi lời mời tham gia Vòng tròn tin cậy.");
  }
  async function containment(): Promise<boolean> {
    if (!selectedTx) return false;
    try {
      await request(`/ops/incidents/${selectedTx.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ops_id: "usr_linh_03",
          action: "blacklist_recipient",
          notes:
            "Nhân viên xác nhận gian lận và đưa tài khoản nhận vào danh sách chặn.",
        }),
      });
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể xử lý trên máy chủ: ${error.message}`
          : "Không thể xử lý vụ việc trên máy chủ.",
      );
      return false;
    }
    update({
      ...data,
      transactions: data.transactions.map((tx) =>
        tx.id === selectedTx.id ? { ...tx, status: "blocked" } : tx,
      ),
      blacklist: [...new Set([...data.blacklist, selectedTx.account])],
    });
    setToast("Đã chặn giao dịch và thêm tài khoản vào danh sách theo dõi.");
    return true;
  }

  const roleLabel =
    role === "victim"
      ? "Người được bảo vệ"
      : role === "guardian"
        ? "Người thân"
        : "Vận hành gian lận";
  return (
    <main className={`app-shell ${role === "fraud_ops" ? "ops-shell" : ""}`}>
      <section className="main-area">
        <header className="topbar">
          <div className="topbar-brand">
            <span className="brand-mark">
              <Image
                src="/waterpeach_logo.png"
                alt="waterpeach"
                width={38}
                height={38}
                priority
              />
            </span>
            <div className="crumb">
              <span>waterpeach</span>
              <span className="crumb-slash">/</span>
              <b>{roleLabel}</b>
            </div>
          </div>
          <div className="top-actions">
            <button className="reset-demo-top" onClick={resetDemo}>
              Đặt lại dữ liệu demo
            </button>
            <span className="connection-tag">
              <i />
              {apiConnected ? "API" : "DEMO"}
            </span>
          </div>
        </header>
        <div className="content-wrap">
          {role === "victim" ? (
            <VictimPanel
              data={data}
              amount={amount}
              setAmount={setAmount}
              account={account}
              setAccount={setAccount}
              bank={bank}
              setBank={setBank}
              note={note}
              setNote={setNote}
              busy={busy}
              submitTransfer={submitTransfer}
              threshold={threshold}
              setThreshold={setThreshold}
              protect={protect}
              setProtect={setProtect}
              scamText={scamText}
              setScamText={setScamText}
              scamFile={scamFile}
              setScamFile={setScamFile}
              scamResult={scamResult}
              analyzeScam={analyzeScam}
              shareScam={shareScam}
              addGuardian={addGuardian}
              toast={setToast}
              logout={() => sessionStorage.removeItem("waterpeach-demo-role")}
            />
          ) : role === "guardian" ? (
            <GuardianPanel
              data={data}
              decide={decide}
              logout={() => sessionStorage.removeItem("waterpeach-demo-role")}
              page={guardianPage ?? "alerts"}
            />
          ) : (
            <FraudOpsWorkspace
              data={data}
              incidents={visibleIncidents}
              filter={filter}
              setFilter={setFilter}
              query={query}
              setQuery={setQuery}
              selected={selectedTx}
              choose={setSelected}
              contain={containment}
              copied={copied}
              setCopied={setCopied}
              onError={setToast}
            />
          )}
        </div>
      </section>
      {toast && (
        <div className="toast">
          <span>
            <Check size={16} />
          </span>
          {toast}
          <button onClick={() => setToast("")} aria-label="Đóng">
            <X size={15} />
          </button>
        </div>
      )}
    </main>
  );
}

type VictimProps = {
  data: Persisted;
  amount: string;
  setAmount: (v: string) => void;
  account: string;
  setAccount: (v: string) => void;
  bank: string;
  setBank: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  busy: boolean;
  submitTransfer: (e: React.FormEvent<HTMLFormElement>) => void;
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
  addGuardian: () => void;
  toast: (v: string) => void;
  logout: () => void;
};

function VictimPanel(p: VictimProps) {
  const [screen, setScreen] = useState<
    "home" | "transfer" | "circle" | "security" | "profile"
  >("home");
  const [showScam, setShowScam] = useState(false);
  const [search, setSearch] = useState("");
  return (
    <div className="victim-view">
      <nav className="victim-tabs">
        {(
          [
            ["home", "Tổng quan", House],
            ["transfer", "Chuyển tiền", SendIcon],
            ["circle", "Người thân", Users],
            ["profile", "Hồ sơ", UserCircle2],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            className={screen === id ? "current" : ""}
            onClick={() =>
              id === "profile" ? setScreen("profile") : setScreen(id)
            }
          >
            <Icon size={22} strokeWidth={2} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      {screen === "profile" && (
        <section className="profile-page" aria-labelledby="profile-title">
          <div className="section-row">
            <div>
              <span className="eyebrow">TÀI KHOẢN</span>
              <h2 id="profile-title">Hồ sơ của bác</h2>
              <p>Thông tin tài khoản và phiên đăng nhập</p>
            </div>
          </div>
          <div className="profile-settings-list">
            <button onClick={() => p.toast("Thông tin hồ sơ của Bác Minh.")}>
              <UserCircle2 />
              <span>
                Hồ sơ của tôi<small>Thông tin cá nhân và tài khoản</small>
              </span>
              <ChevronRight />
            </button>
            <button onClick={() => setScreen("security")}>
              <ShieldCheck />
              <span>
                Bảo mật<small>Cài đặt bảo vệ và hạn mức</small>
              </span>
              <ChevronRight />
            </button>
            <button
              onClick={() =>
                p.toast("Đổi mật khẩu chưa khả dụng với tài khoản demo.")
              }
            >
              <KeyRound />
              <span>
                Thay đổi mật khẩu<small>Cập nhật mật khẩu đăng nhập</small>
              </span>
              <ChevronRight />
            </button>
            <button
              onClick={() =>
                p.toast("Chính sách quyền riêng tư của waterpeach.")
              }
            >
              <FileText />
              <span>
                Chính sách<small>Quyền riêng tư và điều khoản</small>
              </span>
              <ChevronRight />
            </button>
            <Link href="/login" onClick={p.logout}>
              <LogOut />
              <span>Đăng xuất</span>
              <ChevronRight />
            </Link>
          </div>
        </section>
      )}
      {screen === "home" && (
        <>
          <div className="bank-hero">
            <div className="bank-hero-top">
              <span>
                <span className="bank-logo">wp</span> Ví an toàn{" "}
                <ChevronDown size={14} />
              </span>
              <span>
                •••• 0628 <Wallet size={16} />
              </span>
            </div>
            <div className="balance-label">SỐ DƯ KHẢ DỤNG</div>
            <div className="balance">{fmt(p.data.balance)}</div>
            <div className="bank-hero-bottom">
              <span>
                <ShieldCheck size={15} /> Được bảo vệ bởi waterpeach
              </span>
              <span>
                Vietcombank <span className="bank-symbol">◉</span>
              </span>
            </div>
            <div className="hero-orb orb-one" />
            <div className="hero-orb orb-two" />
          </div>
          <div className="quick-actions">
            <button onClick={() => setScreen("transfer")}>
              <span className="quick-icon mint">
                <ArrowUpRight />
              </span>
              <b>Chuyển tiền</b>
            </button>
            <button
              onClick={() =>
                p.toast(
                  "Tính năng thanh toán hóa đơn sẽ được kết nối với ngân hàng.",
                )
              }
            >
              <span className="quick-icon lavender">
                <FileSearch />
              </span>
              <b>Thanh toán</b>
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
          <div className="section-row">
            <div>
              <h2>Giao dịch gần đây</h2>
              <p>Lịch sử giao dịch của riêng bác</p>
            </div>
            <button
              className="text-btn"
              onClick={() => setSearch(search ? "" : "show")}
            >
              {search ? "Đóng tìm kiếm" : "Xem tất cả"}
            </button>
          </div>
          {search && (
            <input
              className="search-input history-search"
              placeholder="Tìm người nhận hoặc mã giao dịch"
              value={search === "show" ? "" : search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <div className="transaction-list">
            {p.data.transactions
              .filter(
                (tx) =>
                  search === "show" ||
                  !search ||
                  `${tx.recipient} ${tx.id}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
              )
              .map((tx) => (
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
                  </div>
                  <div className="tx-amount">
                    <b>-{fmt(tx.amount)}</b>
                    <small className={`status-text ${tx.status}`}>
                      {statusText(tx.status)}
                    </small>
                  </div>
                </div>
              ))}
          </div>
          <div className="safe-card">
            <span className="safe-icon">
              <ShieldCheck size={20} />
            </span>
            <div>
              <b>Gia đình luôn bên bác</b>
              <p>
                {p.data.guardians.length} người thân đang trong Vòng tròn tin
                cậy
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
      {screen === "transfer" && <TransferCard {...p} />}
      {screen === "circle" && (
        <div className="white-card circle-page">
          <div className="section-row">
            <div>
              <h2>Vòng tròn tin cậy</h2>
              <p>Chỉ nhận cảnh báo giao dịch cần kiểm tra</p>
            </div>
            <span className="count-pill">{p.data.guardians.length} / 3</span>
          </div>
          {p.data.guardians.map((person, i) => (
            <div className="member-row" key={person}>
              <span className={`member-avatar m${i}`}>
                {person.split(" ")[0].slice(0, 1)}
              </span>
              <div>
                <b>{person}</b>
                <small>Đã liên kết · Chỉ xem cảnh báo</small>
              </div>
              <button
                className="remove-btn"
                onClick={() => {
                  const next = {
                    ...p.data,
                    guardians: p.data.guardians.filter(
                      (item) => item !== person,
                    ),
                  };
                  localStorage.setItem("waterpeach-demo", JSON.stringify(next));
                  window.location.reload();
                }}
              >
                Gỡ
              </button>
            </div>
          ))}
          <button className="add-member" onClick={p.addGuardian}>
            <Plus size={17} /> Mời người thân{" "}
            <small>Liên kết an toàn qua số điện thoại</small>
          </button>
          <div className="privacy-box">
            <LockKeyhole size={17} />
            <span>
              <b>Quyền riêng tư của bác</b>
              <small>
                Người thân không xem được số dư hay giao dịch thường ngày.
              </small>
            </span>
          </div>
        </div>
      )}
      {screen === "security" && (
        <div className="white-card security-page">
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
              onClick={() => p.setProtect(!p.protect)}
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
              onChange={(e) => p.setThreshold(Number(e.target.value))}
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
    </div>
  );
}
function statusText(status: TxStatus) {
  return status === "cooling_off"
    ? "Đang chờ xác minh"
    : status === "blocked"
      ? "Đã chặn"
      : status === "released"
        ? "Đã mở khóa"
        : "Hoàn tất";
}
function TransferCard(p: VictimProps) {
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
      <form onSubmit={p.submitTransfer}>
        <label className="field-label">
          Tài khoản người nhận
          <input
            required
            value={p.account}
            onChange={(e) => p.setAccount(e.target.value)}
            placeholder="Nhập số tài khoản"
            inputMode="numeric"
          />
          <small>Nhập số tài khoản ngân hàng nhận</small>
        </label>
        <label className="field-label">
          Ngân hàng nhận
          <select
            required
            value={p.bank}
            onChange={(event) => p.setBank(event.target.value)}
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
            onChange={(e) => p.setAmount(e.target.value.replace(/[^\d]/g, ""))}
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
        <div className="transfer-tip">
          <Shield size={17} />
          <span>
            <b>Bác cứ bình tĩnh, chúng tôi sẽ kiểm tra giúp.</b>
            <small>
              Nếu thấy bất thường, giao dịch sẽ tạm giữ để người thân xác minh.
            </small>
          </span>
        </div>
        <button className="primary-btn" disabled={p.busy}>
          {p.busy ? <span className="spinner" /> : <ShieldCheck size={18} />}{" "}
          {p.busy ? "Đang kiểm tra giao dịch…" : "Kiểm tra & tiếp tục"}
        </button>
      </form>
    </div>
  );
}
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
      {p.scamResult && (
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
              <b>
                {p.scamResult.risk_score}/100 ·{" "}
                {p.scamResult.risk_score > 60
                  ? "Cần cảnh giác"
                  : "Ít dấu hiệu rủi ro"}
              </b>
              <small>{p.scamResult.scam_category}</small>
            </div>
          </div>
          <p>{p.scamResult.summary}</p>
          {p.scamResult.tactics_detected.map((t) => (
            <div className="tactic-row" key={t.tactic}>
              <b>{t.tactic}</b>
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
          <button className="secondary-btn full-btn" onClick={p.shareScam}>
            <Send size={15} /> Gửi cảnh báo cho gia đình
          </button>
        </div>
      )}
    </div>
  );
}

function GuardianPanel({
  data,
  decide,
  logout,
  page,
}: {
  data: Persisted;
  decide: (tx: Tx, decision: Decision) => void;
  logout: () => void;
  page: GuardianPage;
}) {
  const activePage = page;
  const [profileSection, setProfileSection] = useState("");
  const navigation: {
    id: GuardianPage;
    label: string;
    shortLabel: string;
    href: string;
  }[] = [
    {
      id: "alerts",
      label: "Cảnh báo",
      shortLabel: "Cảnh báo",
      href: "/guardian",
    },
    {
      id: "feed",
      label: "Bảng tin an toàn",
      shortLabel: "Bảng tin",
      href: "/guardian/feed",
    },
    {
      id: "family",
      label: "Gia đình",
      shortLabel: "Gia đình",
      href: "/guardian/family",
    },
    {
      id: "profile",
      label: "Hồ sơ",
      shortLabel: "Hồ sơ",
      href: "/guardian/profile",
    },
  ];
  function renderIcon(page: GuardianPage, size: number) {
    if (page === "alerts") return <Bell size={size} />;
    if (page === "feed") return <ShieldCheck size={size} />;
    if (page === "family") return <Users size={size} />;
    return <UserCircle2 size={size} />;
  }
  const pending = data.transactions.filter(
    (tx) => tx.status === "cooling_off" && tx.decision === "pending",
  );
  return (
    <div className="guardian-view">
      <nav className="guardian-desktop-nav" aria-label="Điều hướng Người thân">
        {navigation.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={activePage === item.id ? "is-active" : undefined}
            aria-current={activePage === item.id ? "page" : undefined}
          >
            {renderIcon(item.id, 19)}
            <span>{item.label}</span>
            {item.id === "alerts" && pending.length > 0 && (
              <b>{pending.length}</b>
            )}
          </Link>
        ))}
      </nav>
      <div className="page-heading">
        <div>
          <div className="eyebrow">GIA ĐÌNH · VÒNG TRÒN TIN CẬY</div>
          <h1>
            {activePage === "alerts"
              ? "Chào anh Nam"
              : activePage === "feed"
                ? "Bảng tin an toàn"
                : activePage === "family"
                  ? "Gia đình của anh"
                  : "Hồ sơ của anh"}
            {activePage === "alerts" && <span> ✳</span>}
          </h1>
          <p>
            {activePage === "alerts"
              ? "Gia đình đang an toàn. Đây là những điều cần anh để mắt."
              : activePage === "feed"
                ? "Cập nhật và khuyến nghị giúp gia đình phòng tránh lừa đảo."
                : activePage === "family"
                  ? "Thông tin người thân được liên kết và quyền riêng tư của gia đình."
                  : "Quản lý hồ sơ và tùy chọn tài khoản của anh."}
          </p>
        </div>
        {activePage === "alerts" && (
          <span className="heading-date">
            <span className="live-dot" /> Đang kết nối
          </span>
        )}
      </div>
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
              <span className="summary-caption">Trong phiên demo này</span>
            </div>
            <div className="summary-card">
              <span className="summary-icon violet">
                <Users size={17} />
              </span>
              <small>Người thân được bảo vệ</small>
              <b>01</b>
              <span className="summary-caption">Bác Minh · Bố</span>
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
                  <div className="alert-avatar">BM</div>
                  <div>
                    <b>
                      Bác Minh <span>· Bố</span>
                    </b>
                    <small>Giao dịch cần kiểm tra · {tx.created}</small>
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
      {activePage === "family" && (
        <div className="guardian-family-page">
          <section className="white-card guardian-member-card">
            <span className="alert-avatar">BM</span>
            <div>
              <h2>Bác Minh</h2>
              <p>Bố · Người thân được bảo vệ</p>
              <span className="member-status">
                <Check size={14} /> Đang liên kết
              </span>
            </div>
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
      {activePage === "profile" && (
        <section className="role-profile-card" id="guardian-profile">
          <div className="section-row">
            <div>
              <span className="eyebrow">TÀI KHOẢN</span>
              <h2>Hồ sơ của anh</h2>
              <p>Anh Nam · Người thân được liên kết</p>
            </div>
          </div>
          <ProfileSettings
            onLogout={logout}
            onInfo={(title) => setProfileSection(title)}
          />
          {profileSection && (
            <p className="profile-inline-message">
              {profileSection === "Hồ sơ của tôi"
                ? "Anh Nam · Người thân được liên kết với Bác Minh."
                : profileSection === "Bảo mật"
                  ? "Tài khoản demo đang dùng phiên đăng nhập an toàn."
                  : profileSection === "Chính sách"
                    ? "Waterpeach chỉ chia sẻ cảnh báo cần xác minh với người thân."
                    : "Chức năng này chưa khả dụng trong tài khoản demo."}
            </p>
          )}
        </section>
      )}
      <nav
        className="workspace-bottom-nav guardian-bottom-nav"
        aria-label="Điều hướng Người thân"
      >
        {navigation.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={activePage === item.id ? "is-active" : undefined}
            aria-current={activePage === item.id ? "page" : undefined}
          >
            {renderIcon(item.id, 18)}
            <span>{item.shortLabel}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
