"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  UserProfile,
  AuthUser,
  TrustedCircleResponse,
  GuardianAlertsResponse,
  SafetyFeedResponse,
  IncidentQueueResponse,
  TransactionDetail,
  RealtimeEvent,
  AddMemberRequest,
  UpdateSettingsRequest,
  FamilyLink,
} from "@/types/api";
import { FraudOpsWorkspace } from "./fraud-ops/fraud-ops-workspace";
import { GuardianPanel } from "./guardian/guardian-panel";
import { Topbar } from "./topbar";
import { VictimPanel } from "./victim/victim-panel";
import { request } from "@/lib/api-client";
import { clearAuthSession, getAccessToken, getAuthUser } from "@/lib/auth";
import { Check, X } from "lucide-react";
import type {
  Decision,
  GuardianPage,
  Persisted,
  Role,
  ScamResult,
  Tx,
} from "./workspace-types";

const formatTransactionTime = (value: string) =>
  new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

const emptyData: Persisted = { transactions: [], balance: 0, guardians: [], blacklist: [], feed: [] };
const AUTH_CHECK_CACHE_MS = 10 * 60 * 1000;
let verifiedAuthCache: { token: string; user: AuthUser; checkedAt: number } | null = null;
let authCheckInFlight: { token: string; promise: Promise<AuthUser> } | null = null;

function getVerifiedAuthUser(token: string): Promise<AuthUser> {
  if (
    verifiedAuthCache?.token === token &&
    Date.now() - verifiedAuthCache.checkedAt < AUTH_CHECK_CACHE_MS
  ) {
    return Promise.resolve(verifiedAuthCache.user);
  }
  if (authCheckInFlight?.token === token) return authCheckInFlight.promise;

  const promise = request<AuthUser>("/auth/me").then((user) => {
    verifiedAuthCache = { token, user, checkedAt: Date.now() };
    return user;
  });
  authCheckInFlight = { token, promise };
  void promise.then(
    () => { if (authCheckInFlight?.promise === promise) authCheckInFlight = null; },
    () => { if (authCheckInFlight?.promise === promise) authCheckInFlight = null; },
  );
  return promise;
}

export function Workspace({
  role,
  guardianPage,
}: {
  role: Role;
  guardianPage?: GuardianPage;
}) {
  const router = useRouter();
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [data, setData] = useState<Persisted>(emptyData);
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
  const [scamShared, setScamShared] = useState(false);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [copied, setCopied] = useState(false);
  const [threshold, setThreshold] = useState(5000000);
  const [protect, setProtect] = useState(true);
  const [apiConnected, setApiConnected] = useState(false);
  const [circleMembers, setCircleMembers] = useState<FamilyLink[]>([]);

  useEffect(() => {
    const token = getAccessToken();
    const storedUser = getAuthUser();
    if (!token || !storedUser) {
      router.replace("/login");
      return;
    }
    const rolePath: Record<Role, string> = {
      victim: "/victim",
      guardian: "/guardian",
      fraud_ops: "/fraud-ops",
    };
    if (storedUser.role !== role) {
      router.replace(rolePath[storedUser.role]);
      return;
    }
    let active = true;
    void getVerifiedAuthUser(token)
      .then((currentUser) => {
        if (!active) return;
        setAuthUser(currentUser);
        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        clearAuthSession();
        router.replace("/login");
      });
    return () => { active = false; };
  }, [role, router]);
  const refreshWorkspace = useCallback(async () => {
    if (!authUser) return;
    const userId = authUser.user_id;
    if (role === "victim") {
      const [profile, circle, feed] = await Promise.all([
        request<UserProfile>(`/users/${encodeURIComponent(userId)}/profile`),
        request<TrustedCircleResponse>(`/family/trusted-circle?victim_id=${encodeURIComponent(userId)}`),
        request<SafetyFeedResponse>(`/family/safety-feed?family_member_id=${encodeURIComponent(userId)}`),
      ]);
      setData((current) => ({ ...current, balance: profile.balance,
        guardians: circle.members.map((m) => `${m.guardian_name} · ${m.relationship}`),
        feed: feed.items.map((item) => item.summary),
        transactions: profile.recent_transactions.map((tx) => ({ id: tx.tx_id, recipient: tx.recipient_name, account: "—", bank: "", amount: tx.amount, note: "", score: 0, risk: "LOW", status: tx.status, decision: "pending", created: formatTransactionTime(tx.created_at), reason: "Giao dịch từ tài khoản của bạn." })) }));
      setThreshold(circle.settings.protection_threshold);
      setProtect(circle.settings.sensitive_hours_enabled);
      setCircleMembers(circle.members);
    } else if (role === "guardian") {
      const [alerts, feed] = await Promise.all([
        request<GuardianAlertsResponse>(`/guardian/alerts?guardian_id=${encodeURIComponent(userId)}`),
        request<SafetyFeedResponse>(`/family/safety-feed?family_member_id=${encodeURIComponent(userId)}`),
      ]);
      setData((current) => ({ ...current, transactions: alerts.alerts.map((tx) => ({ id: tx.tx_id, recipient: tx.recipient_name, account: tx.recipient_account, bank: tx.recipient_bank, amount: tx.amount, note: "", score: tx.ai_risk_score, risk: tx.risk_level, status: tx.status, decision: tx.guardian_decision, created: formatTransactionTime(tx.created_at), reason: tx.reasoning_for_guardian })), feed: feed.items.map((item) => item.summary) }));
    } else {
      const queue = await request<IncidentQueueResponse>("/ops/incidents");
      setData((current) => ({ ...current, transactions: queue.incidents.map((tx) => ({ id: tx.tx_id, recipient: tx.recipient_name, account: tx.recipient_account, bank: "", amount: tx.amount, note: "", score: tx.ai_risk_score, risk: tx.priority_badge, status: tx.status, decision: tx.guardian_decision, opsDecision: tx.ops_decision, created: formatTransactionTime(tx.created_at), reason: "", senderName: tx.victim_name, ageGroup: tx.victim_age_group })) }));
    }
    setApiConnected(true);
  }, [authUser, role]);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void refreshWorkspace().catch(() => { if (!cancelled) setApiConnected(false); });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready, role, refreshWorkspace]);
  useEffect(() => {
    if (!ready) return;
    const apiBase = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "http://localhost:8000/api/v1";
    const wsBase = apiBase.replace(/^http/, "ws");
    let socket: WebSocket | undefined;
    let retryId: number | undefined;
    let stopped = false;
    const connect = () => {
      if (stopped) return;
      const connection = new WebSocket(`${wsBase}/ws/events?role=${role}`);
      socket = connection;
      connection.onopen = () => {
        if (stopped) {
          connection.close(1000, "Workspace unmounted");
          return;
        }
        setApiConnected(true);
      };
      connection.onmessage = (message: MessageEvent<string>) => {
        try {
          const event = JSON.parse(message.data) as RealtimeEvent;
          if (event.event === "DEMO_DATA_RESET") {
            setData(emptyData);
            return;
          }
          void refreshWorkspace().catch(() => setApiConnected(false));
        } catch { /* Ignore malformed realtime frames. */ }
      };
      connection.onclose = () => { if (!stopped) { setApiConnected(false); retryId = window.setTimeout(connect, 2500); } };
      connection.onerror = () => setApiConnected(false);
    };
    // Let React Strict Mode's development-only setup/cleanup pass finish first.
    const connectId = window.setTimeout(connect, 0);
    return () => {
      stopped = true;
      if (connectId) window.clearTimeout(connectId);
      if (retryId) window.clearTimeout(retryId);
      if (socket?.readyState === WebSocket.OPEN) socket.close(1000, "Workspace unmounted");
    };
  }, [ready, role, refreshWorkspace]);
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

  async function resetDemo() {
    try {
      await request("/demo/reset", { method: "POST" });
      setScamResult(null);
      await refreshWorkspace();
      setToast("Đã khôi phục dữ liệu demo ban đầu.");
    } catch (error) { setToast(error instanceof Error ? `Không thể khôi phục dữ liệu: ${error.message}` : "Không thể khôi phục dữ liệu."); }
  }
  async function submitTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount.replace(/\D/g, ""));
    if (!account.trim() || !bank || value < 10000) {
      setToast("Vui lòng kiểm tra số tài khoản và số tiền.");
      return;
    }
    setBusy(true);
    try {
      const created = await request<TransactionDetail>("/transactions/transfer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sender_id: authUser?.user_id ?? "usr_minh_01",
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
      const tx: Tx = { id: created.tx_id, recipient: created.recipient_name, account: created.recipient_account, bank: created.recipient_bank, amount: created.amount, note: created.transfer_note, score: created.ai_risk_score, risk: created.ai_analysis.risk_level, status: created.status, decision: created.guardian_decision, created: formatTransactionTime(created.created_at), reason: created.ai_analysis.reasoning_for_victim };
      setData((current) => ({ ...current, transactions: [tx, ...current.transactions] }));
      setSelected(tx.id);
      setAmount(""); setAccount(""); setBank(""); setNote("");
      setApiConnected(true);
      setToast(created.status === "cooling_off" ? "Giao dịch đang tạm giữ để xác minh." : "Đã ghi nhận giao dịch.");
    } catch (error) {
      setToast(error instanceof Error ? `Không thể tạo giao dịch: ${error.message}` : "Không thể tạo giao dịch.");
    } finally {
      setBusy(false);
    }
  }
  async function decide(tx: Tx, decision: Decision) {
    try {
      await request(`/guardian/transactions/${tx.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardian_id: authUser?.user_id ?? "usr_nam_02",
          decision,
          note: "Đã xác minh với người thân.",
        }),
      });
      await refreshWorkspace();
    } catch (error) {
      setToast(error instanceof Error ? `Không thể cập nhật quyết định: ${error.message}` : "Không thể cập nhật quyết định.");
      return;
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
      const form = new FormData();
      form.append("submitted_by", authUser?.user_id ?? "usr_minh_01"); form.append("raw_text", scamText); form.append("share_to_family", "true");
      if (scamFile) form.append("file", scamFile);
      result = await request<ScamResult>("/scam-check/analyze", { method: "POST", body: form });
    } catch (error) {
      setToast(error instanceof Error ? `Không thể kiểm tra nội dung: ${error.message}` : "Không thể kiểm tra nội dung.");
      setBusy(false);
      return;
    }
    setScamResult(result);
    setScamShared(result.shared_to_family);
    setBusy(false);
  }
  async function shareScam() {
    if (!scamResult) return;
    if (!scamShared) { setToast("Báo cáo này chưa được gửi đến gia đình."); return; }
    setToast("Đã gửi cảnh báo đến gia đình và bộ phận phòng chống lừa đảo.");
  }
  async function addGuardian(member: AddMemberRequest) {
    try {
      await request("/family/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(member) });
      await refreshWorkspace(); setToast("Đã thêm người thân vào Vòng tròn tin cậy.");
    } catch (error) {
      setToast(error instanceof Error ? `Không thể thêm người thân: ${error.message}` : "Không thể thêm người thân.");
      throw error;
    }
  }
  async function removeGuardian(linkId: string) {
    try { await request(`/family/members/${encodeURIComponent(linkId)}`, { method: "DELETE" }); await refreshWorkspace(); }
    catch (error) { setToast(error instanceof Error ? `Không thể gỡ thành viên: ${error.message}` : "Không thể gỡ thành viên."); }
  }
  async function saveProtectionSettings(settings: UpdateSettingsRequest) {
    try { await request("/family/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) }); await refreshWorkspace(); }
    catch (error) { setToast(error instanceof Error ? `Không thể lưu cài đặt: ${error.message}` : "Không thể lưu cài đặt."); }
  }
  async function containment(): Promise<boolean> {
    if (!selectedTx) return false;
    try {
      await request(`/ops/incidents/${selectedTx.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ops_id: authUser?.user_id ?? "usr_linh_03",
          action: "cancel_and_refund",
          add_to_blacklist: true,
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
    await refreshWorkspace();
    setToast("Đã chặn giao dịch và thêm tài khoản vào danh sách theo dõi.");
    return true;
  }

  const roleLabel =
    role === "victim"
      ? "Người được bảo vệ"
      : role === "guardian"
        ? "Người thân"
        : "Vận hành gian lận";
  if (!ready || !authUser) {
    return (
      <main className="app-shell mobile-app consumer-shell" aria-busy="true">
        <section className="main-area">
          <div className="content-wrap">
            <p role="status">Đang xác minh phiên đăng nhập…</p>
          </div>
        </section>
      </main>
    );
  }
  return (
    <main
      className={`app-shell ${role === "fraud_ops" ? "ops-shell" : "mobile-app consumer-shell"}`}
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
              userId={authUser?.user_id ?? "usr_minh_01"}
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
              removeGuardian={removeGuardian}
              saveProtectionSettings={saveProtectionSettings}
              circleMembers={circleMembers}
              toast={setToast}
              logout={clearAuthSession}
            />
          ) : role === "guardian" ? (
            <GuardianPanel
              data={data}
              decide={decide}
              logout={clearAuthSession}
              page={guardianPage ?? "alerts"}
            />
          ) : (
            <FraudOpsWorkspace
              data={data}
              operatorName={authUser.name}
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
