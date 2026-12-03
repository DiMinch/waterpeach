"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  LinkExistingProtectedMemberRequest,
  FamilyLinkActionResponse,
  UpdateSettingsRequest,
  FamilyLink,
  ProtectedMember,
  ProtectedMembersResponse,
  OpsAction,
  OpsActionResponse,
  AuthUser,
  TopupResponse,
} from "@/types/api";
import {
  clearAuthSession,
  ensureDemoAuthSession,
  getAuthToken,
  readStoredAuthUser,
} from "@/lib/auth-session";
import { showCoolingOffBrowserNotification } from "@/lib/web-push";
import { FraudOpsWorkspace } from "./fraud-ops/fraud-ops-workspace";
import { GuardianPanel } from "./guardian/guardian-panel";
import { Topbar } from "./topbar";
import { VictimPanel } from "./victim/victim-panel";
import { ApiRequestError, getWsBaseUrl, request } from "@/lib/api-client";
import { Bell, Check, ShieldAlert, ShieldCheck, X } from "lucide-react";
import type {
  Decision,
  GuardianPage,
  Persisted,
  Role,
  ScamResult,
  Tx,
} from "./workspace-types";

const formatTransactionDate = (value: string) =>
  new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));

const formatTransactionTime = (value: string) => {
  const date = new Date(value);
  const timePart = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  return `${formatTransactionDate(value)} · ${timePart}`;
};

const emptyData: Persisted = { transactions: [], balance: 0, guardians: [], blacklist: [], feed: [] };

const DEFAULT_ACTORS: Record<Role, { user_id: string; name: string }> = {
  victim: { user_id: "usr_minh_01", name: "Bác Minh" },
  guardian: { user_id: "usr_nam_02", name: "Anh Nam" },
  fraud_ops: { user_id: "usr_linh_03", name: "Chị Linh" },
};

function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "web_ssr";
  try {
    const existing = window.localStorage.getItem("waterpeach-device-id");
    if (existing) return existing;
    const generated = `web_${crypto.randomUUID().slice(0, 8)}`;
    window.localStorage.setItem("waterpeach-device-id", generated);
    return generated;
  } catch {
    return "web_browser";
  }
}

export function Workspace({
  role,
  guardianPage,
  victimProfilePage,
  victimProfileSection,
  victimHistoryPage,
  guardianProfileSection,
  demoAutoAuth = false,
}: {
  role: Role;
  guardianPage?: GuardianPage;
  victimProfilePage?: boolean;
  victimProfileSection?: string;
  victimHistoryPage?: boolean;
  guardianProfileSection?: string;
  demoAutoAuth?: boolean;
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
  const [transferError, setTransferError] = useState("");
  const [lastTransferOutcome, setLastTransferOutcome] = useState<TransactionDetail | null>(null);
  const [decidingTxId, setDecidingTxId] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<"action" | "feed">("action");
  const transferDraftKeyRef = useRef<{ sig: string; key: string } | null>(null);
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
    let cancelled = false;
    async function initAuth() {
      const stored = readStoredAuthUser(role);
      if (stored) {
        if (!cancelled) {
          setAuthUser(stored);
          setReady(true);
        }
        return;
      }
      if (demoAutoAuth) {
        const autoUser = await ensureDemoAuthSession(role);
        if (!cancelled) {
          setAuthUser(autoUser);
          setReady(true);
        }
        return;
      }
      const loginPath = `/login/${role === "fraud_ops" ? "fraud-ops" : role}`;
      window.location.replace(loginPath);
    }
    void initAuth();
    return () => {
      cancelled = true;
    };
  }, [demoAutoAuth, role]);
  const refreshWorkspace = useCallback(async () => {
    if (role === "victim") {
      const [profile, circle, feed] = await Promise.all([
        request<UserProfile>(`/users/${encodeURIComponent(currentUserId)}/profile`, { authRole: "victim" }),
        request<TrustedCircleResponse>(`/family/trusted-circle?victim_id=${encodeURIComponent(currentUserId)}`, { authRole: "victim" }),
        request<SafetyFeedResponse>(`/family/safety-feed?family_member_id=${encodeURIComponent(currentUserId)}`, { authRole: "victim" }),
      ]);
      const coolingIds = profile.recent_transactions
        .filter((tx) => tx.status === "cooling_off")
        .slice(0, 5)
        .map((tx) => tx.tx_id);
      const coolingDetails = await Promise.all(
        coolingIds.map((txId) =>
          request<TransactionDetail>(`/transactions/${encodeURIComponent(txId)}`, { authRole: "victim" }).catch(() => null),
        ),
      );
      const detailMap = new Map(
        coolingDetails
          .filter((item): item is TransactionDetail => item !== null)
          .map((item) => [item.tx_id, item]),
      );
      setData((current) => ({ ...current, balance: profile.balance,
        guardians: circle.members
          .filter((m) => m.status === "active" || m.status === "unlink_pending")
          .map((m) => `${m.guardian_name} · ${m.relationship}`),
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
            createdAt: tx.created_at,
            createdDate: formatTransactionDate(tx.created_at),
            reason: detail?.ai_analysis.reasoning_for_victim || "Giao dịch từ tài khoản của bạn.",
          };
        }) }));
      setThreshold(circle.settings.protection_threshold);
      setProtect(circle.settings.sensitive_hours_enabled);
      setCircleMembers(circle.members);
    } else if (role === "guardian") {
      const [alerts, feed, membersRes] = await Promise.all([
        request<GuardianAlertsResponse>(`/guardian/alerts?guardian_id=${encodeURIComponent(currentUserId)}`, { authRole: "guardian" }),
        request<SafetyFeedResponse>(`/family/safety-feed?family_member_id=${encodeURIComponent(currentUserId)}`, { authRole: "guardian" }),
        request<ProtectedMembersResponse>(`/guardian/protected-members?guardian_id=${encodeURIComponent(currentUserId)}`, { authRole: "guardian" }),
      ]);
      setProtectedMembers(membersRes.members);
      setData((current) => ({ ...current, transactions: alerts.alerts.map((tx) => ({ id: tx.tx_id, recipient: tx.recipient_name, account: tx.recipient_account, bank: tx.recipient_bank, amount: tx.amount, note: "", score: tx.ai_risk_score, risk: tx.risk_level, status: tx.status, decision: tx.guardian_decision, coolingOffExpiresAt: tx.cooling_off_expires_at, verificationQuestions: questionsByTx[tx.tx_id], created: formatTransactionTime(tx.created_at), createdAt: tx.created_at, createdDate: formatTransactionDate(tx.created_at), reason: tx.reasoning_for_guardian, victimName: tx.victim_name, relationship: tx.relationship })), feed: feed.items.map((item) => item.summary) }));
    } else {
      const queue = await request<IncidentQueueResponse>("/ops/incidents?limit=100", { authRole: "fraud_ops" });
      setData((current) => ({ ...current, transactions: queue.incidents.map((tx) => ({ id: tx.tx_id, recipient: tx.recipient_name, account: tx.recipient_account, bank: "", amount: tx.amount, note: "", score: tx.ai_risk_score, risk: tx.priority_badge, status: tx.status, decision: tx.guardian_decision, opsDecision: tx.ops_decision, created: formatTransactionTime(tx.created_at), createdAt: tx.created_at, createdDate: formatTransactionDate(tx.created_at), reason: "Chưa có phần giải thích chi tiết cho giao dịch này.", senderName: tx.victim_name, ageGroup: tx.victim_age_group })) }));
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
      const token = getAuthToken(role);
      if (!token) return;
      const activeSocket = new WebSocket(
        `${wsBase}/ws/events?role=${role}&token=${encodeURIComponent(token)}`,
      );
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
          if (event.event === "TX_COOLING_OFF_TRIGGERED" && role === "guardian") {
            void showCoolingOffBrowserNotification(event.payload);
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
  useEffect(() => {
    if (!notifOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [notifOpen]);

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
    if (busy) return;
    setTransferError("");
    const cleanAccount = account.trim();
    const value = Number(amount.replace(/\D/g, ""));
    if (cleanAccount.length < 4) {
      const msg = "Số tài khoản người nhận phải có ít nhất 4 ký tự.";
      setTransferError(msg);
      setToast(msg);
      return;
    }
    if (!bank) {
      const msg = "Vui lòng chọn ngân hàng nhận.";
      setTransferError(msg);
      setToast(msg);
      return;
    }
    if (value < 10000) {
      const msg = "Số tiền chuyển tối thiểu là 10.000 ₫.";
      setTransferError(msg);
      setToast(msg);
      return;
    }
    if (apiConnected && value > data.balance) {
      const msg = "Số dư khả dụng không đủ để thực hiện giao dịch này.";
      setTransferError(msg);
      setToast(msg);
      return;
    }
    const draftSig = JSON.stringify([
      currentUserId,
      cleanAccount,
      bank,
      value,
      note.trim(),
      inActiveCall,
    ]);
    if (transferDraftKeyRef.current?.sig !== draftSig) {
      transferDraftKeyRef.current = { sig: draftSig, key: crypto.randomUUID() };
    }
    const idempotencyKey = transferDraftKeyRef.current.key;
    const transferBody = JSON.stringify({
      sender_id: currentUserId,
      recipient_name: recipientName.trim() || "Người nhận mới",
      recipient_account: cleanAccount,
      recipient_bank: bank,
      amount: value,
      transfer_note: note,
      device_id: getOrCreateDeviceId(),
      in_active_call: inActiveCall,
      is_copy_pasted_account: true,
    });
    const sendTransferRequest = () =>
      request<TransactionDetail>("/transactions/transfer", {
        method: "POST",
        authRole: "victim",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: transferBody,
      });

    setBusy(true);
    try {
      let created: TransactionDetail;
      try {
        created = await sendTransferRequest();
      } catch (firstErr) {
        if (
          firstErr instanceof ApiRequestError &&
          (firstErr.errorCode === "IDEMPOTENCY_IN_PROGRESS" ||
            firstErr.errorCode === "REQUEST_TIMEOUT")
        ) {
          await new Promise((resolve) => window.setTimeout(resolve, 1200));
          created = await sendTransferRequest();
        } else {
          throw firstErr;
        }
      }
      const tx: Tx = {
        id: created.tx_id,
        recipient: created.recipient_name,
        account: created.recipient_account,
        bank: created.recipient_bank,
        amount: created.amount,
        note: created.transfer_note,
        score: created.ai_risk_score,
        risk: created.ai_analysis.risk_level,
        status: created.status,
        decision: created.guardian_decision,
        coolingOffExpiresAt: created.cooling_off_expires_at,
        created: formatTransactionTime(created.created_at),
        createdAt: created.created_at,
        createdDate: formatTransactionDate(created.created_at),
        reason: created.ai_analysis.reasoning_for_victim,
      };
      setData((current) => ({
        ...current,
        transactions: [tx, ...current.transactions.filter((item) => item.id !== tx.id)],
      }));
      setSelected(tx.id);
      setLastTransferOutcome(created);
      transferDraftKeyRef.current = null;
      setAmount(""); setAccount(""); setRecipientName(""); setBank(""); setNote(""); setInActiveCall(false);
      await refreshWorkspace();
      setToast(
        created.status === "cooling_off"
          ? "Giao dịch đang tạm giữ để người thân xác minh."
          : created.status === "blocked"
            ? "Giao dịch đã bị chặn do tài khoản nằm trong danh sách cảnh báo."
            : "Chuyển tiền thành công.",
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Không thể tạo giao dịch.";
      setTransferError(msg);
      setToast(`Không thể chuyển tiền: ${msg}`);
    } finally {
      setBusy(false);
    }
  }
  async function topupWallet(topupAmount: number, source: string): Promise<boolean> {
    try {
      const res = await request<TopupResponse>(
        `/users/${encodeURIComponent(currentUserId)}/topup`,
        {
          method: "POST",
          authRole: "victim",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount: topupAmount, source }),
        },
      );
      setData((current) => ({ ...current, balance: res.new_balance }));
      setTransferError("");
      await refreshWorkspace();
      setToast(
        `Đã nạp thành công +${new Intl.NumberFormat("vi-VN").format(res.added_amount)} ₫ vào ví.`,
      );
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Không thể nạp tiền vào ví.";
      setToast(`Không thể nạp tiền: ${msg}`);
      return false;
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
          authRole: "guardian",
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
      result = await request<ScamResult>("/scam-check/analyze", { method: "POST", body: form, authRole: role });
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
      const created = await request<FamilyLink>("/family/members", {
        method: "POST",
        authRole: "victim",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(member),
      });
      await refreshWorkspace();
      setToast(
        created.status === "invite_guardian"
          ? `Đã gửi lời mời tới ${created.guardian_name}. Chờ người thân xác nhận.`
          : "Đã thêm người thân vào Vòng tròn tin cậy.",
      );
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể thêm người thân: ${error.message}`
          : "Không thể thêm người thân.",
      );
    }
  }
  async function addProtectedMember(
    member: Omit<AddProtectedMemberRequest, "guardian_id">,
  ): Promise<boolean> {
    try {
      await request("/guardian/protected-members", {
        method: "POST",
        authRole: "guardian",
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
  async function linkExistingProtectedMember(
    member: Omit<LinkExistingProtectedMemberRequest, "guardian_id">,
  ): Promise<boolean> {
    try {
      const created = await request<ProtectedMember>("/guardian/protected-members/link", {
        method: "POST",
        authRole: "guardian",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...member, guardian_id: currentUserId }),
      });
      await refreshWorkspace();
      setToast(`Đã gửi yêu cầu liên kết bảo vệ tới ${created.victim_name}.`);
      return true;
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể liên kết người thân: ${error.message}`
          : "Không thể liên kết người thân.",
      );
      return false;
    }
  }
  async function requestUnlinkGuardian(linkId: string) {
    try {
      const res = await request<FamilyLinkActionResponse>(
        `/family/members/${encodeURIComponent(linkId)}/request-unlink`,
        {
          method: "POST",
          authRole: "victim",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ victim_id: currentUserId }),
        },
      );
      await refreshWorkspace();
      setToast(res.message);
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể gửi yêu cầu gỡ: ${error.message}`
          : "Không thể gửi yêu cầu gỡ.",
      );
    }
  }
  async function respondFamilyLink(linkId: string, accept: boolean) {
    try {
      const res = await request<FamilyLinkActionResponse>(
        `/family/members/${encodeURIComponent(linkId)}/respond`,
        {
          method: "POST",
          authRole: role,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ actor_id: currentUserId, accept }),
        },
      );
      await refreshWorkspace();
      setToast(res.message);
    } catch (error) {
      setToast(
        error instanceof Error
          ? `Không thể phản hồi yêu cầu: ${error.message}`
          : "Không thể phản hồi yêu cầu.",
      );
    }
  }
  async function saveProtectionSettings(settings: UpdateSettingsRequest) {
    try { await request("/family/settings", { method: "PUT", authRole: "victim", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) }); await refreshWorkspace(); }
    catch (error) { setToast(error instanceof Error ? `Không thể lưu cài đặt: ${error.message}` : "Không thể lưu cài đặt."); }
  }
  async function executeOpsAction(action: OpsAction): Promise<OpsActionResponse | null> {
    if (!selectedTx) return null;
    try {
      const response = await request<OpsActionResponse>(`/ops/incidents/${selectedTx.id}/action`, {
        method: "POST",
        authRole: "fraud_ops",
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
    (tx) => tx.status === "cooling_off" && (role === "victim" || tx.decision === "pending"),
  );
  const victimPendingInvites =
    role === "victim" ? circleMembers.filter((m) => m.status === "invite_victim") : [];
  const guardianPendingConsent =
    role === "guardian"
      ? protectedMembers.filter(
          (m) => m.status === "invite_guardian" || m.status === "unlink_pending",
        )
      : [];
  const totalNotifCount =
    pendingNotifications.length +
    victimPendingInvites.length +
    guardianPendingConsent.length;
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
              onNotification={() => {
                setNotifTab(totalNotifCount > 0 ? "action" : "feed");
                setNotifOpen((open) => !open);
              }}
              notificationCount={totalNotifCount}
            />
            {notifOpen && (
              <div
                className="notif-modal-backdrop"
                onClick={() => setNotifOpen(false)}
              >
                <div
                  className="notif-modal-sheet"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="notif-modal-title"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="notif-modal-head">
                    <div className="notif-modal-title-wrap">
                      <span className="notif-modal-icon">
                        <Bell size={18} />
                      </span>
                      <div>
                        <h3 id="notif-modal-title">Trung tâm thông báo</h3>
                        <small>
                          {totalNotifCount > 0
                            ? `${totalNotifCount} mục cần xác nhận ngay`
                            : "Cập nhật an toàn gia đình"}
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="mobile-notif-close"
                      aria-label="Đóng thông báo"
                      onClick={() => setNotifOpen(false)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <div className="notif-modal-tabs" role="tablist" aria-label="Loại thông báo">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={notifTab === "action"}
                      className={notifTab === "action" ? "is-active" : ""}
                      onClick={() => setNotifTab("action")}
                    >
                      Cần xử lý ({totalNotifCount})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={notifTab === "feed"}
                      className={notifTab === "feed" ? "is-active" : ""}
                      onClick={() => setNotifTab("feed")}
                    >
                      Bảng tin an toàn ({data.feed.length})
                    </button>
                  </div>
                  <div className="mobile-notif-list notif-modal-body">
                    {notifTab === "action" ? (
                      <>
                        {victimPendingInvites.map((invite) => (
                          <div key={invite.link_id} className="mobile-notif-item is-consent">
                            <div className="notif-consent-head">
                              <ShieldCheck size={16} />
                              <b>{invite.guardian_name} muốn kết nối bảo vệ bạn</b>
                            </div>
                            <small>
                              Mối quan hệ: {invite.relationship} · SĐT {invite.guardian_phone}
                            </small>
                            <div className="notif-consent-actions">
                              <button
                                type="button"
                                className="notif-btn-accept"
                                onClick={() => void respondFamilyLink(invite.link_id, true)}
                              >
                                Đồng ý kết nối
                              </button>
                              <button
                                type="button"
                                className="notif-btn-reject"
                                onClick={() => void respondFamilyLink(invite.link_id, false)}
                              >
                                Từ chối
                              </button>
                            </div>
                          </div>
                        ))}
                        {guardianPendingConsent.map((member) => (
                          <div
                            key={member.link_id}
                            className={`mobile-notif-item ${member.status === "unlink_pending" ? "is-alert" : "is-consent"}`}
                          >
                            <div className="notif-consent-head">
                              <ShieldAlert size={16} />
                              <b>
                                {member.status === "unlink_pending"
                                  ? `${member.victim_name} yêu cầu gỡ khỏi Vòng tròn tin cậy`
                                  : `${member.victim_name} mời bạn làm người giám hộ`}
                              </b>
                            </div>
                            <small>
                              {member.status === "unlink_pending"
                                ? "Lưu ý: Nạn nhân bị lừa đảo thường bị kẻ gian ép tắt bảo vệ. Hãy gọi xác nhận trước khi đồng ý."
                                : `Mối quan hệ: ${member.relationship}`}
                            </small>
                            <div className="notif-consent-actions">
                              {member.status === "unlink_pending" ? (
                                <>
                                  <button
                                    type="button"
                                    className="notif-btn-accept"
                                    onClick={() => void respondFamilyLink(member.link_id, false)}
                                  >
                                    Giữ bảo vệ
                                  </button>
                                  <button
                                    type="button"
                                    className="notif-btn-reject"
                                    onClick={() => void respondFamilyLink(member.link_id, true)}
                                  >
                                    Đồng ý gỡ
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="notif-btn-accept"
                                    onClick={() => void respondFamilyLink(member.link_id, true)}
                                  >
                                    Chấp nhận bảo vệ
                                  </button>
                                  <button
                                    type="button"
                                    className="notif-btn-reject"
                                    onClick={() => void respondFamilyLink(member.link_id, false)}
                                  >
                                    Từ chối
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                        {pendingNotifications.map((tx) => (
                          <a
                            key={tx.id}
                            href={role === "guardian" ? "/guardian#guardian-alerts" : "/victim"}
                            className="mobile-notif-item is-alert"
                            onClick={() => setNotifOpen(false)}
                          >
                            <b>
                              {role === "guardian"
                                ? `${tx.victimName ?? "Người thân"} → ${tx.recipient}`
                                : `Đang tạm giữ → ${tx.recipient}`}
                            </b>
                            <small>
                              {new Intl.NumberFormat("vi-VN").format(tx.amount)} ₫ · {tx.created}
                            </small>
                          </a>
                        ))}
                        {totalNotifCount === 0 && (
                          <div className="mobile-notif-empty">
                            Hiện không có cảnh báo hay lời mời nào đang chờ xác nhận.
                          </div>
                        )}
                      </>
                    ) : data.feed.length > 0 ? (
                      data.feed.slice(0, 6).map((item, idx) => (
                        <div key={`${item}-${idx}`} className="mobile-notif-item">
                          <b>Cập nhật an toàn gia đình</b>
                          <small>{item}</small>
                        </div>
                      ))
                    ) : (
                      <div className="mobile-notif-empty">
                        Chưa có cập nhật mới trong bảng tin an toàn.
                      </div>
                    )}
                  </div>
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
              profilePage={victimProfilePage}
              profileSection={victimProfileSection}
              historyPage={victimHistoryPage}
              demoAutoAuth={demoAutoAuth}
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
              topupWallet={topupWallet}
              transferError={transferError}
              lastTransferOutcome={lastTransferOutcome}
              clearTransferFeedback={() => {
                setTransferError("");
                setLastTransferOutcome(null);
              }}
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
              removeGuardian={requestUnlinkGuardian}
              respondFamilyLink={respondFamilyLink}
              saveProtectionSettings={saveProtectionSettings}
              circleMembers={circleMembers}
              toast={setToast}
              logout={clearAuthSession}
            />
          ) : role === "guardian" ? (
            <GuardianPanel
              data={data}
              currentUserId={currentUserId}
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
              linkExistingProtectedMember={linkExistingProtectedMember}
              respondFamilyLink={respondFamilyLink}
              logout={clearAuthSession}
              page={guardianPage ?? "alerts"}
              profileSection={guardianProfileSection}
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
