"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  UserProfile,
  TrustedCircleResponse,
  GuardianAlertsResponse,
  SafetyFeedResponse,
  IncidentQueueResponse,
  TransactionDetail,
} from "@/types/api";
import { FraudOpsWorkspace } from "./fraud-ops/fraud-ops-workspace";
import { GuardianPanel } from "./guardian/guardian-panel";
import { Topbar } from "./topbar";
import { VictimPanel } from "./victim/victim-panel";
import { request } from "@/lib/api-client";
import { Check, X } from "lucide-react";
import type {
  Decision,
  GuardianPage,
  Persisted,
  Role,
  ScamResult,
  Tx,
  TxStatus,
} from "./workspace-types";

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
              reason: "Chưa có phần giải thích chi tiết cho giao dịch này.",
            })),
          }));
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
    setToast("Đã gửi cảnh báo đến gia đình và bộ phận phòng chống lừa đảo.");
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
    <main
      className={`app-shell ${role === "fraud_ops" ? "ops-shell" : "mobile-app"}`}
    >
      <section className="main-area">
        {role !== "fraud_ops" && (
          <Topbar
            roleLabel={roleLabel}
            apiConnected={apiConnected}
            resetDemo={resetDemo}
            onNotification={() => {
              const pendingCount = data.transactions.filter(
                (tx) =>
                  tx.status === "cooling_off" && tx.decision === "pending",
              ).length;
              setToast(
                role === "guardian" && pendingCount > 0
                  ? `Có ${pendingCount} giao dịch cần anh xác minh.`
                  : data.feed[0] ?? "Chưa có thông báo mới.",
              );
            }}
            notificationCount={
              role === "guardian"
                ? data.transactions.filter(
                    (tx) =>
                      tx.status === "cooling_off" && tx.decision === "pending",
                  ).length
                : 0
            }
          />
        )}
        <div className="content-wrap">
          {/* Chọn giao diện theo vai trò; mỗi vai trò có panel và điều hướng riêng. */}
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
              apiConnected={apiConnected}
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
