"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  UserProfile,
  TrustedCircleResponse,
  GuardianAlertsResponse,
  GuardianDecisionResponse,
  SafetyFeedResponse,
  IncidentQueueResponse,
  TransactionDetail,
  RealtimeEvent,
  AddMemberRequest,
  AddProtectedMemberRequest,
  UpdateSettingsRequest,
  FamilyLink,
  ProtectedMember,
  ProtectedMembersResponse,
  OpsAction,
  OpsActionResponse,
  AuthUser,
} from "@/types/api";
import { clearAuthSession, readStoredAuthUser } from "@/lib/auth-session";
import { FraudOpsWorkspace } from "./fraud-ops/fraud-ops-workspace";
import { GuardianPanel } from "./guardian/guardian-panel";
import { Topbar } from "./topbar";
import { VictimPanel } from "./victim/victim-panel";
import { getWsBaseUrl, request } from "@/lib/api-client";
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

const DEFAULT_ACTORS: Record<Role, { user_id: string; name: string }> = {
  victim: { user_id: "usr_minh_01", name: "Bác Minh" },
  guardian: { user_id: "usr_nam_02", name: "Anh Nam" },
  fraud_ops: { user_id: "usr_linh_03", name: "Chị Linh" },
};

export function Workspace({
  role,
  guardianPage,
}: {
  role: Role;
  guardianPage?: GuardianPage;
}) {
  const [data, setData] = useState<Persisted>(emptyData);
  const [ready, setReady] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [toast, setToast] = useState("");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [bank, setBank] = useState("");
  const [note, setNote] = useState("");
  const [inActiveCall, setInActiveCall] = useState(false);
  const [busy, setBusy] = useState(false);
  const [decidingTxId, setDecidingTxId] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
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
  const [protectedMembers, setProtectedMembers] = useState<ProtectedMember[]>([]);
  const [questionsByTx, setQuestionsByTx] = useState<Record<string, string[]>>({});

  const currentUserId = authUser?.user_id ?? DEFAULT_ACTORS[role].user_id;
  const currentUserName = authUser?.name ?? DEFAULT_ACTORS[role].name;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAuthUser(readStoredAuthUser(role));
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [role]);
  const refreshWorkspace = useCallback(async () => {
    if (role === "victim") {
      const [profile, circle, feed] = await Promise.all([
        request<UserProfile>(`/users/${encodeURIComponent(currentUserId)}/profile`),
        request<TrustedCircleResponse>(`/family/trusted-circle?victim_id=${encodeURIComponent(currentUserId)}`),
        request<SafetyFeedResponse>(`/family/safety-feed?family_member_id=${encodeURIComponent(currentUserId)}`),
      ]);
      const coolingIds = profile.recent_transactions
        .filter((tx) => tx.status === "cooling_off")
        .slice(0, 5)
        .map((tx) => tx.tx_id);
      const coolingDetails = await Promise.all(
        coolingIds.map((txId) =>
          request<TransactionDetail>(`/transactions/${encodeURIComponent(txId)}`).catch(() => null),
        ),
      );
      const detailMap = new Map(
        coolingDetails
          .filter((item): item is TransactionDetail => item !== null)
          .map((item) => [item.tx_id, item]),
      );
      setData((current) => ({ ...current, balance: profile.balance,
        guardians: circle.members.map((m) => `${m.guardian_name} · ${m.relationship}`),
        feed: feed.items.map((item) => item.summary),
        transactions: profile.recent_transactions.map((tx) => {
          const detail = detailMap.get(tx.tx_id);
          return {
            id: tx.tx_id,
            recipient: tx.recipient_name,
            account: detail?.recipient_account ?? "—",
            bank: detail?.recipient_bank ?? "",
            amount: tx.amount,
            note: detail?.transfer_note ?? "",
            score: detail?.ai_risk_score ?? 0,
            risk: detail?.ai_analysis.risk_level ?? "LOW",
            status: tx.status,
            decision: detail?.guardian_decision ?? "pending",
            coolingOffExpiresAt: detail?.cooling_off_expires_at ?? null,
            created: formatTransactionTime(tx.created_at),
            reason: detail?.ai_analysis.reasoning_for_victim || "Giao dịch từ tài khoản của bạn.",
          };
        }) }));
      setThreshold(circle.settings.protection_threshold);
      setProtect(circle.settings.sensitive_hours_enabled);
      setCircleMembers(circle.members);
    } else if (role === "guardian") {
      const [alerts, feed, membersRes] = await Promise.all([
        request<GuardianAlertsResponse>(`/guardian/alerts?guardian_id=${encodeURIComponent(currentUserId)}`),
        request<SafetyFeedResponse>(`/family/safety-feed?family_member_id=${encodeURIComponent(currentUserId)}`),
        request<ProtectedMembersResponse>(`/guardian/protected-members?guardian_id=${encodeURIComponent(currentUserId)}`),
      ]);
      setProtectedMembers(membersRes.members);
      setData((current) => ({ ...current, transactions: alerts.alerts.map((tx) => ({ id: tx.tx_id, recipient: tx.recipient_name, account: tx.recipient_account, bank: tx.recipient_bank, amount: tx.amount, note: "", score: tx.ai_risk_score, risk: tx.risk_level, status: tx.status, decision: tx.guardian_decision, coolingOffExpiresAt: tx.cooling_off_expires_at, verificationQuestions: questionsByTx[tx.tx_id], created: formatTransactionTime(tx.created_at), reason: tx.reasoning_for_guardian, victimName: tx.victim_name, relationship: tx.relationship })), feed: feed.items.map((item) => item.summary) }));
    } else {
      const queue = await request<IncidentQueueResponse>("/ops/incidents");
      setData((current) => ({ ...current, transactions: queue.incidents.map((tx) => ({ id: tx.tx_id, recipient: tx.recipient_name, account: tx.recipient_account, bank: "", amount: tx.amount, note: "", score: tx.ai_risk_score, risk: tx.priority_badge, status: tx.status, decision: tx.guardian_decision, opsDecision: tx.ops_decision, created: formatTransactionTime(tx.created_at), reason: "Chưa có phần giải thích chi tiết cho giao dịch này.", senderName: tx.victim_name, ageGroup: tx.victim_age_group })) }));
    }
    setApiConnected(true);
  }, [currentUserId, questionsByTx, role]);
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
    const wsBase = getWsBaseUrl();
    let socket: WebSocket | null = null;
    let retryId: number | undefined;
    let stopped = false;
    const connect = () => {
      if (stopped) return;
      const activeSocket = new WebSocket(`${wsBase}/ws/events?role=${role}`);
      socket = activeSocket;
      activeSocket.onopen = () => {
        if (stopped || socket !== activeSocket) {
          activeSocket.close(1000, "Workspace changed");
          return;
        }
        setApiConnected(true);
      };
      activeSocket.onmessage = (message: MessageEvent<string>) => {
        if (stopped || socket !== activeSocket) return;
        try {
          const event = JSON.parse(message.data) as RealtimeEvent;
          if (event.event === "DEMO_DATA_RESET") {
            setData(emptyData);
            return;
          }
          void refreshWorkspace().catch(() => setApiConnected(false));
        } catch { /* Ignore malformed realtime frames. */ }
      };
      activeSocket.onclose = () => {
        if (socket === activeSocket) socket = null;
        if (!stopped) {
          setApiConnected(false);
          retryId = window.setTimeout(connect, 2500);
        }
      };
      activeSocket.onerror = () => {
        if (!stopped && socket === activeSocket) setApiConnected(false);
      };
    };
    // Defer the initial handshake so an immediate effect cleanup cannot close a CONNECTING socket.
    const connectId = window.setTimeout(connect, 0);
    return () => {
      stopped = true;
      if (connectId !== undefined) window.clearTimeout(connectId);
      if (retryId !== undefined) window.clearTimeout(retryId);
      if (!socket) return;

      const closingSocket = socket;
      closingSocket.onmessage = null;
      closingSocket.onerror = null;
      closingSocket.onclose = null;
      if (closingSocket.readyState === WebSocket.OPEN) {
        closingSocket.close(1000, "Workspace changed");
      } else if (closingSocket.readyState === WebSocket.CONNECTING) {
        closingSocket.onopen = () => closingSocket.close(1000, "Workspace changed");
      }
      socket = null;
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
            sender_id: currentUserId,
            recipient_name: recipientName.trim() || "Người nhận mới",
            recipient_account: account,
            recipient_bank: bank,
            amount: value,
            transfer_note: note,
            in_active_call: inActiveCall,
            is_copy_pasted_account: true,
          }),
        },
      );
      const tx: Tx = { id: created.tx_id, recipient: created.recipient_name, account: created.recipient_account, bank: created.recipient_bank, amount: created.amount, note: created.transfer_note, score: created.ai_risk_score, risk: created.ai_analysis.risk_level, status: created.status, decision: created.guardian_decision, coolingOffExpiresAt: created.cooling_off_expires_at, created: formatTransactionTime(created.created_at), reason: created.ai_analysis.reasoning_for_victim };
      setData((current) => ({ ...current, transactions: [tx, ...current.transactions] }));
      setSelected(tx.id);
      setAmount(""); setAccount(""); setRecipientName(""); setBank(""); setNote(""); setInActiveCall(false);
      await refreshWorkspace();
      setToast(created.status === "cooling_off" ? "Giao dịch đang tạm giữ để xác minh." : "Đã ghi nhận giao dịch.");
    } catch (error) {
      setToast(error instanceof Error ? `Không thể tạo giao dịch: ${error.message}` : "Không thể tạo giao dịch.");
    } finally {
      setBusy(false);
    }
  }
  async function decide(tx: Tx, decision: Decision) {
    if (decidingTxId) return;
    setDecidingTxId(tx.id);
    try {
      const result = await request<GuardianDecisionResponse>(
        `/guardian/transactions/${tx.id}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            guardian_id: currentUserId,
            decision,
            note: "Đã xác minh với người thân.",
          }),
        },
      );
      if (result.suggested_verification_questions.length > 0) {
        setQuestionsByTx((prev) => ({
          ...prev,
          [tx.id]: result.suggested_verification_questions,
        }));
      }
      setData((current) => ({
        ...current,
        transactions: current.transactions.map((item) =>
          item.id === tx.id
            ? {
                ...item,
                decision: result.guardian_decision,
                status: result.status,
                coolingOffExpiresAt: result.cooling_off_expires_at,
                verificationQuestions:
                  result.suggested_verification_questions.length > 0
                    ? result.suggested_verification_questions
                    : item.verificationQuestions,
              }
            : item,
        ),
      }));
      void refreshWorkspace().catch(() => {});
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể cập nhật quyết định: ${error.message}`
          : "Không thể cập nhật quyết định.",
      );
      return;
    } finally {
      setDecidingTxId(null);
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
      form.append("submitted_by", currentUserId); form.append("raw_text", scamText); form.append("share_to_family", "true");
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
    } catch (error) { setToast(error instanceof Error ? `Không thể thêm người thân: ${error.message}` : "Không thể thêm người thân."); }
  }
  async function addProtectedMember(
    member: Omit<AddProtectedMemberRequest, "guardian_id">,
  ): Promise<boolean> {
    try {
      await request("/guardian/protected-members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...member, guardian_id: currentUserId }),
      });
      await refreshWorkspace();
      setToast("Đã tạo và liên kết tài khoản người thân cần bảo vệ.");
      return true;
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể tạo tài khoản người thân: ${error.message}`
          : "Không thể tạo tài khoản người thân.",
      );
      return false;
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
  async function executeOpsAction(action: OpsAction): Promise<OpsActionResponse | null> {
    if (!selectedTx) return null;
    try {
      const response = await request<OpsActionResponse>(`/ops/incidents/${selectedTx.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ops_id: currentUserId,
          action,
          add_to_blacklist: action === "cancel_and_refund" || action === "blacklist_recipient",
          notes:
            action === "release_transaction"
              ? "Nhân viên xác nhận hợp lệ và mở khóa giao dịch."
              : action === "export_report"
                ? "Xuất báo cáo tra soát giao dịch."
                : "Nhân viên xác nhận gian lận và đưa tài khoản nhận vào danh sách chặn.",
        }),
      });
      if (action !== "export_report") {
        await refreshWorkspace();
      }
      setToast(
        action === "release_transaction"
          ? "Đã mở khóa giao dịch cho khách hàng."
          : action === "export_report"
            ? `Đã xuất báo cáo tra soát ${response.incident_report.report_id}.`
            : "Đã chặn giao dịch và thêm tài khoản vào danh sách theo dõi.",
      );
      return response;
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể xử lý trên máy chủ: ${error.message}`
          : "Không thể xử lý vụ việc trên máy chủ.",
      );
      return null;
    }
  }

  const roleLabel =
    role === "victim"
      ? "Người được bảo vệ"
      : role === "guardian"
        ? "Người thân"
        : "Vận hành gian lận";
  const pendingNotifications = data.transactions.filter(
    (tx) => tx.status === "cooling_off" && tx.decision === "pending",
  );
  return (
    <main
      className={`app-shell ${role === "fraud_ops" ? "ops-shell" : "mobile-app"}`}
    >
      <section className="main-area">
        {role !== "fraud_ops" && (
          <>
            <Topbar
              roleLabel={roleLabel}
              apiConnected={apiConnected}
              resetDemo={resetDemo}
              onNotification={() => setNotifOpen((open) => !open)}
              notificationCount={
                role === "guardian" ? pendingNotifications.length : 0
              }
            />
            {notifOpen && (
              <div
                className="mobile-notif-popover"
                role="dialog"
                aria-label="Thông báo gần đây"
              >
                <div className="mobile-notif-head">
                  <b>
                    {role === "guardian"
                      ? `Thông báo (${pendingNotifications.length} chờ xác minh)`
                      : "Thông báo an toàn"}
                  </b>
                  <button
                    type="button"
                    className="mobile-notif-close"
                    aria-label="Đóng thông báo"
                    onClick={() => setNotifOpen(false)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="mobile-notif-list">
                  {pendingNotifications.length > 0 ? (
                    pendingNotifications.slice(0, 5).map((tx) => (
                      <a
                        key={tx.id}
                        href={
                          role === "guardian"
                            ? "/guardian#guardian-alerts"
                            : "/victim"
                        }
                        className="mobile-notif-item is-alert"
                        onClick={() => setNotifOpen(false)}
                      >
                        <b>
                          {tx.victimName ?? "Người thân"} → {tx.recipient}
                        </b>
                        <small>
                          {new Intl.NumberFormat("vi-VN").format(tx.amount)} ₫ ·{" "}
                          {tx.created}
                        </small>
                      </a>
                    ))
                  ) : data.feed.length > 0 ? (
                    data.feed.slice(0, 3).map((item, idx) => (
                      <div key={`${item}-${idx}`} className="mobile-notif-item">
                        <b>Cập nhật an toàn gia đình</b>
                        <small>{item}</small>
                      </div>
                    ))
                  ) : (
                    <div className="mobile-notif-empty">
                      Hiện chưa có thông báo mới.
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
        <div className="content-wrap">
          {/* Chọn giao diện theo vai trò; mỗi vai trò có panel và điều hướng riêng. */}
          {role === "victim" ? (
      <VictimPanel
              data={data}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              amount={amount}
              setAmount={setAmount}
              account={account}
              setAccount={setAccount}
              recipientName={recipientName}
              setRecipientName={setRecipientName}
              bank={bank}
              setBank={setBank}
              note={note}
              setNote={setNote}
              inActiveCall={inActiveCall}
              setInActiveCall={setInActiveCall}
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
              currentUserName={currentUserName}
              protectedMembers={protectedMembers}
              decide={decide}
              decidingTxId={decidingTxId}
              scamText={scamText}
              setScamText={setScamText}
              scamFile={scamFile}
              setScamFile={setScamFile}
              scamResult={scamResult}
              analyzeScam={analyzeScam}
              busy={busy}
              addProtectedMember={addProtectedMember}
              logout={clearAuthSession}
              page={guardianPage ?? "alerts"}
            />
          ) : (
            <FraudOpsWorkspace
              data={data}
              apiConnected={apiConnected}
              currentUserName={currentUserName}
              incidents={visibleIncidents}
              filter={filter}
              setFilter={setFilter}
              query={query}
              setQuery={setQuery}
              selected={selectedTx}
              choose={setSelected}
              onOpsAction={executeOpsAction}
              logout={clearAuthSession}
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
