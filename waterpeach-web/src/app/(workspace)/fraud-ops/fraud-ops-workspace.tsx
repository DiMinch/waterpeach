"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  FileSearch,
  FileText,
  KeyRound,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  X,
} from "lucide-react";
import { request } from "@/lib/api-client";
import type {
  BlacklistCreateRequest,
  BlacklistEntry,
  BlacklistListResponse,
  EntityType,
  IncidentQueueResponse,
  IncidentBrief,
  OpsAction,
  OpsActionResponse,
  OpsCopilotBrief,
  OpsScamReportItem,
  OpsScamReportListResponse,
  VerifyEntityResponse,
} from "@/types/api";
import type { Persisted, Tx } from "@/app/(workspace)/workspace-types";

const fmt = (n: number) => `${new Intl.NumberFormat("vi-VN").format(n)} ₫`;
const statusText = (status: Tx["status"]) =>
  status === "cooling_off"
    ? "Đang chờ xác minh"
    : status === "blocked"
      ? "Đã chặn"
      : status === "released"
        ? "Đã mở khóa"
        : "Hoàn tất";
const actionText = (action: string) =>
  action === "confirm_fraud_and_blacklist"
    ? "Xác nhận gian lận và chặn tài khoản"
    : action === "auto_resolve_false_positive"
      ? "Xác nhận giao dịch an toàn"
      : action === "hold_and_call_customer"
        ? "Tiếp tục tạm giữ và gọi xác minh khách hàng"
        : "Tiếp tục xem xét vụ việc";
const scamPatternText = (pattern: string) =>
  (
    ({
      INVESTMENT_SCAM: "Lừa đảo đầu tư",
      TASK_OR_INVESTMENT_SCAM: "Lừa đảo nhiệm vụ hoặc đầu tư",
      POLICE_OR_AUTHORITY_IMPERSONATION:
        "Giả danh công an hoặc cơ quan chức năng",
      POLICE_IMPERSONATION: "Giả danh công an",
      FAKE_POLICE: "Giả danh công an",
      FAKE_DELIVERY_OR_UTILITY_SCAM: "Giả danh giao hàng hoặc dịch vụ tiện ích",
      MANUAL_REPORT: "Báo cáo thủ công",
      OPS_CONFIRMED_FRAUD: "Gian lận đã được xác nhận",
    }) as Record<string, string>
  )[pattern] ?? "Chưa phân loại";

type CopilotMessage = {
  id: string;
  txId: string;
  role: "assistant" | "user";
  content: string;
  detail?: string;
  error?: boolean;
  usedFallback?: boolean;
};

export function FraudOpsWorkspace({
  data,
  apiConnected,
  currentUserName,
  incidents,
  filter,
  setFilter,
  query,
  setQuery,
  selected,
  choose,
  onOpsAction,
  logout,
  copied,
  setCopied,
  onError,
}: {
  data: Persisted;
  apiConnected: boolean;
  currentUserName: string;
  incidents: Tx[];
  filter: string;
  setFilter: (v: string) => void;
  query: string;
  setQuery: (v: string) => void;
  selected: Tx | undefined;
  choose: (v: string) => void;
  onOpsAction: (action: OpsAction) => Promise<OpsActionResponse | null>;
  logout: () => void;
  copied: boolean;
  setCopied: (v: boolean) => void;
  onError: (message: string) => void;
}) {
  const [tab, setTab] = useState("brief");
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileSection, setProfileSection] = useState("");
  const pathname = usePathname();
  const router = useRouter();
  const routeSection = pathname.split("/").filter(Boolean).at(-1) ?? "";
  const sections = [
    "overview",
    "queue",
    "threats",
    "scams",
    "copilot",
    "reports",
  ];
  const activePage = sections.includes(routeSection)
    ? routeSection
    : "overview";
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copilotQuestion, setCopilotQuestion] = useState("");
  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([]);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const [riskFilter, setRiskFilter] = useState("all");
  const [incidentBrief, setIncidentBrief] = useState<IncidentBrief | null>(
    null,
  );
  const [blacklist, setBlacklist] = useState<BlacklistListResponse["entries"]>(
    [],
  );
  const [scamReports, setScamReports] = useState<OpsScamReportItem[]>([]);
  const [blType, setBlType] = useState<EntityType>("bank_account");
  const [blValue, setBlValue] = useState("");
  const [blPattern, setBlPattern] = useState("MANUAL_REPORT");
  const [blBusy, setBlBusy] = useState(false);
  const [verifyName, setVerifyName] = useState("");
  const [verifyTaxCode, setVerifyTaxCode] = useState("");
  const [verifyUrl, setVerifyUrl] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyEntityResponse | null>(
    null,
  );
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [opsStats, setOpsStats] = useState<IncidentQueueResponse["stats"] | null>(null);
  const count = data.transactions.length;
  const [script, setScript] = useState(
    "Chào bác Minh, cháu là Linh từ bộ phận Bảo vệ Khách hàng. Giao dịch của bác đang được tạm giữ để bảo vệ tài sản. Bác vui lòng ngắt cuộc gọi hiện tại và gọi cho người thân bằng số đã lưu để xác minh nhé.",
  );
  const filtered = incidents.filter(
    (tx) =>
      (riskFilter === "all" ||
        (riskFilter === "critical"
          ? tx.score >= 85
          : riskFilter === "high"
            ? tx.score >= 60 && tx.score < 85
            : riskFilter === "medium"
              ? tx.score >= 35 && tx.score < 60
              : tx.score < 35)),
  );
  const currentChat = copilotMessages.filter(
    (message) => message.txId === selected?.id,
  );
  function navigateTo(section: string) {
    router.push(
      section === "overview" ? "/fraud-ops" : `/fraud-ops/${section}`,
    );
    setSidebarOpen(false);
  }
  useEffect(() => {
    if (
      !apiConnected ||
      activePage !== "queue" ||
      !selected?.id ||
      !incidents.some((tx) => tx.id === selected.id)
    )
      return;
    let cancelled = false;
    request<IncidentBrief>(
      `/ops/incidents/${encodeURIComponent(selected.id)}/brief`,
    )
      .then((brief) => {
        if (!cancelled) {
          setIncidentBrief(brief);
          setScript(brief.deescalation_copilot.call_script);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled)
          onError(
            error instanceof Error
              ? `Không tải được phân tích vụ việc: ${error.message}`
              : "Không tải được phân tích vụ việc.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, apiConnected, incidents, selected?.id, onError]);
  useEffect(() => {
    if (!apiConnected) return;
    let cancelled = false;
    request<IncidentQueueResponse>("/ops/incidents").then((queue) => {
      if (!cancelled) setOpsStats(queue.stats);
    }).catch((error: unknown) => {
      if (!cancelled) onError(error instanceof Error ? `Không tải được chỉ số hàng đợi: ${error.message}` : "Không tải được chỉ số hàng đợi.");
    });
    return () => { cancelled = true; };
  }, [activePage, apiConnected, incidents.length, onError]);
  useEffect(() => {
    if (activePage !== "threats" && activePage !== "overview") return;
    let cancelled = false;
    request<BlacklistListResponse>("/ops/blacklist")
      .then((result) => {
        if (!cancelled) setBlacklist(result.entries);
      })
      .catch((error: unknown) => {
        if (!cancelled)
          onError(
            error instanceof Error
              ? `Không tải được danh sách cảnh báo: ${error.message}`
              : "Không tải được danh sách cảnh báo.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, onError]);
  useEffect(() => {
    if (activePage !== "scams") return;
    let cancelled = false;
    request<OpsScamReportListResponse>("/ops/scam-reports")
      .then((result) => {
        if (!cancelled) setScamReports(result.items);
      })
      .catch((error: unknown) => {
        if (!cancelled)
          onError(
            error instanceof Error
              ? `Không tải được báo cáo lừa đảo: ${error.message}`
              : "Không tải được báo cáo lừa đảo.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, onError]);

  async function addManualBlacklist(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!blValue.trim() || blBusy) return;
    setBlBusy(true);
    try {
      const payload: BlacklistCreateRequest = {
        entity_type: blType,
        entity_value: blValue.trim(),
        scam_pattern: blPattern.trim() || "MANUAL_REPORT",
        status: "confirmed_blacklisted",
      };
      const entry = await request<BlacklistEntry>("/ops/blacklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setBlacklist((prev) => [
        entry,
        ...prev.filter((item) => item.id !== entry.id),
      ]);
      setBlValue("");
    } catch (error) {
      onError(
        error instanceof Error
          ? `Không thể thêm vào danh sách đen: ${error.message}`
          : "Không thể thêm vào danh sách đen.",
      );
    } finally {
      setBlBusy(false);
    }
  }

  async function runVerifyEntity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!verifyName.trim() && !verifyTaxCode.trim() && !verifyUrl.trim()) || verifyBusy) {
      return;
    }
    setVerifyBusy(true);
    try {
      const res = await request<VerifyEntityResponse>("/ai/verify-entity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient_name: verifyName.trim() || null,
          tax_code: verifyTaxCode.trim() || null,
          url: verifyUrl.trim() || null,
          enable_web_search: true,
        }),
      });
      setVerifyResult(res);
    } catch (error) {
      onError(
        error instanceof Error
          ? `Không thể tra cứu pháp nhân: ${error.message}`
          : "Không thể tra cứu pháp nhân.",
      );
    } finally {
      setVerifyBusy(false);
    }
  }
  useEffect(() => {
    if (chatLogRef.current)
      chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
  }, [currentChat, copilotLoading]);

  async function askCopilot(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = copilotQuestion.trim();
    if (!selected || !question || copilotLoading) return;
    const txId = selected.id;
    const historyPayload = currentChat
      .filter((message) => !message.error)
      .slice(-10)
      .map((message) => ({
        role: message.role,
        content: message.content,
      }));
    setCopilotMessages((messages) => [
      ...messages,
      {
        id: crypto.randomUUID(),
        txId,
        role: "user",
        content: question,
      },
    ]);
    setCopilotQuestion("");
    setCopilotLoading(true);
    try {
      const result = await request<OpsCopilotBrief>("/ai/ops-copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tx_id: selected.id,
          victim_name: selected.senderName,
          amount: selected.amount,
          recipient_name: selected.recipient,
          recipient_account: selected.account,
          transfer_note: selected.note,
          ai_risk_score: selected.score,
          scam_category: "SUSPICIOUS_TRANSFER",
          guardian_decision: selected.decision,
          matched_reports_count:
            incidentBrief?.network_threat_intel.matched_reports_count ?? 0,
          scam_summary:
            incidentBrief?.tx_id === selected.id
              ? incidentBrief.case_summary
              : selected.reason,
          operator_question: question,
          chat_history: historyPayload,
        }),
      });
      setCopilotMessages((messages) => [
        ...messages,
        {
          id: crypto.randomUUID(),
          txId,
          role: "assistant",
          content: result.operator_answer || result.case_summary,
          detail: `Hướng xử lý: ${actionText(result.recommended_action)} · Độ tin cậy ${Math.round(result.confidence_score * 100)}%`,
          usedFallback: result.used_fallback,
        },
      ]);
    } catch (error) {
      setCopilotMessages((messages) => [
        ...messages,
        {
          id: crypto.randomUUID(),
          txId,
          role: "assistant",
          content:
            "Chưa thể nhận phản hồi. Hãy kiểm tra kết nối máy chủ rồi thử lại.",
          error: true,
        },
      ]);
      onError(
        error instanceof Error
          ? `Trợ lý AI chưa phản hồi: ${error.message}`
          : "Trợ lý AI chưa phản hồi.",
      );
    } finally {
      setCopilotLoading(false);
    }
  }
  return (
    <div className="ops-view">
      {/* Menu bên: chuyển giữa tổng quan, hàng đợi, tình báo, báo cáo và trợ lý. */}
      <aside
        className={`ops-sidebar ${sidebarOpen ? "open" : ""}`}
        aria-label="Điều hướng Fraud Ops"
      >
        <div className="ops-sidebar-brand">
          <span className="ops-brand-mark">w</span>
          <span>
            waterpeach<small>VẬN HÀNH RỦI RO</small>
          </span>
        </div>
        <span className="ops-nav-caption">KHÔNG GIAN LÀM VIỆC</span>
        {[
          ["overview", "Tổng quan", Activity],
          ["queue", "Hàng đợi vụ việc", FileSearch],
          ["threats", "Tình báo gian lận", ShieldAlert],
          ["scams", "Báo cáo lừa đảo", FileText],
          ["copilot", "Trợ lý AI", Sparkles],
          ["reports", "Báo cáo xử lý", Check],
        ].map(([key, label, Icon]) => {
          const ItemIcon = Icon as typeof Activity;
          return (
            <button
              key={key as string}
              className={`ops-side-link ${activePage === key ? "active" : ""}`}
              aria-current={activePage === key ? "page" : undefined}
              onClick={() => navigateTo(key as string)}
            >
              <ItemIcon size={19} />
              <span>{label as string}</span>
              {key === "queue" && filtered.length > 0 && (
                <b>{filtered.length}</b>
              )}
            </button>
          );
        })}
        <div className="ops-sidebar-bottom">
          <div className="ops-system-status">
            <i />
            Hệ thống đang hoạt động
          </div>
          <button
            className="ops-side-link"
            onClick={() => setProfileOpen(!profileOpen)}
          >
            <UserCircle2 size={19} />
            <span>{currentUserName} · Vận hành</span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      {/* Lớp phủ để đóng menu bên khi chạm ra ngoài trên màn hình nhỏ. */}
      {sidebarOpen && (
        <button
          type="button"
          className="ops-sidebar-backdrop"
          aria-label="Đóng điều hướng"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      {/* Thanh công cụ đầu trang: menu, tìm kiếm, trạng thái hệ thống và thông báo. */}
      <div className="ops-admin-header">
        <button
          aria-label="Mở điều hướng"
          aria-expanded={sidebarOpen}
          className="ops-mobile-menu"
          onClick={() => setSidebarOpen(!sidebarOpen)}
        >
          <Menu />
        </button>
        <div>
          <span>Vận hành</span>
          <ChevronRight size={15} />
          <b>
            {activePage === "overview"
              ? "Tổng quan"
              : activePage === "queue"
                ? "Hàng đợi vụ việc"
                : activePage === "threats"
                  ? "Tình báo gian lận"
                  : activePage === "scams"
                    ? "Báo cáo lừa đảo"
                    : activePage === "copilot"
                      ? "Trợ lý AI"
                      : "Báo cáo xử lý"}
          </b>
        </div>
        <label>
          <Search size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Tìm vụ việc, tài khoản…"
          />
        </label>
        <span className="ops-ai-status">
          <i />
          Hệ thống AI sẵn sàng
        </span>
        <button
          aria-label="Mở hàng đợi vụ việc"
          title="Mở hàng đợi vụ việc"
          className="ops-notification"
          onClick={() => navigateTo("queue")}
        >
          <Bell size={19} />
        </button>
        <span className="ops-admin-avatar">CL</span>
      </div>
      {/* Tổng quan: chỉ số vận hành, phân bố rủi ro, tóm tắt AI và vụ việc gần đây. */}
      {activePage === "overview" && (
        <section
          className="ops-overview"
          aria-label="Tổng quan vận hành gian lận"
        >
          <div className="ops-page-heading">
            <div>
              <h2>Tổng quan</h2>
            </div>
            <button
              onClick={() => navigateTo("queue")}
              className="ops-primary-action"
            >
              Xem hàng đợi vụ việc <ChevronRight size={17} />
            </button>
          </div>
          <div className="ops-kpi-grid">
            {[
              ["Tổng số vụ việc", incidents.length, FileSearch],
              [
                "Rủi ro nghiêm trọng",
                incidents.filter((tx) => tx.score >= 85).length,
                ShieldAlert,
              ],
              [
                "Chờ xem xét",
                incidents.filter((tx) => tx.status === "cooling_off").length,
                Activity,
              ],
              [
                "Đã xác nhận gian lận",
                incidents.filter((tx) => tx.decision === "flag_scam").length,
                ShieldCheck,
              ],
              [
                "Giao dịch đã chặn",
                data.transactions.filter((tx) => tx.status === "blocked")
                  .length,
                LockKeyhole,
              ],
            ].map(([label, value, Icon]) => {
              const KpiIcon = Icon as typeof Activity;
              return (
                <article className="ops-kpi" key={label as string}>
                  <span className="ops-kpi-icon">
                    <KpiIcon size={19} />
                  </span>
                  <span className="ops-kpi-label">{label as string}</span>
                  <b>{value as number}</b>
                </article>
              );
            })}
          </div>
          <div className="ops-overview-grid">
            <section className="ops-card risk-overview">
              <div className="ops-card-heading">
                <div>
                  <h3>Phân bố rủi ro</h3>
                </div>
                <span>Hàng đợi hiện tại</span>
              </div>
              {[
                [
                  "Nghiêm trọng",
                  incidents.filter((tx) => tx.score >= 85).length,
                  "critical",
                ],
                [
                  "Cao",
                  incidents.filter((tx) => tx.score >= 60 && tx.score < 85)
                    .length,
                  "high",
                ],
                [
                  "Trung bình",
                  incidents.filter((tx) => tx.score >= 35 && tx.score < 60)
                    .length,
                  "medium",
                ],
                ["Thấp", incidents.filter((tx) => tx.score < 35).length, "low"],
              ].map(([name, total, kind]) => (
                <div className="ops-risk-row" key={name as string}>
                  <span>{name as string}</span>
                  <div>
                    <i
                      className={`risk-bar ${kind}`}
                      style={{
                        width: `${incidents.length ? Math.max(4, (Number(total) / incidents.length) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <b>{total as number}</b>
                </div>
              ))}
            </section>
            <section className="ops-card ai-summary">
              <div className="ops-card-heading">
                <div>
                  <h3>
                    <Sparkles size={17} /> Tóm tắt AI
                  </h3>
                </div>
              </div>
              <p>
                {incidents.length
                  ? `${incidents.filter((tx) => tx.score >= 85).length} vụ việc có mức rủi ro cao hoặc nghiêm trọng đang chờ xử lý. Hãy xem xét vụ việc rủi ro cao nhất và xác minh thông tin người nhận.`
                  : "Hiện không có vụ việc nào cần xem xét."}
              </p>
              <button onClick={() => navigateTo("copilot")}>
                Mở trợ lý AI <ChevronRight size={16} />
              </button>
            </section>
          </div>
          <section className="ops-card ops-recent">
            <div className="ops-card-heading">
              <div>
                <h3>Vụ việc gần đây</h3>
              </div>
              <button onClick={() => navigateTo("queue")}>
                Xem tất cả <ChevronRight size={16} />
              </button>
            </div>
            <div className="ops-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>VỤ VIỆC</th>
                    <th>KHÁCH HÀNG</th>
                    <th>NỘI DUNG</th>
                    <th>ĐIỂM RỦI RO</th>
                    <th>TRẠNG THÁI</th>
                    <th>THỜI GIAN</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {incidents.slice(0, 5).map((tx) => (
                    <tr
                      key={tx.id}
                      tabIndex={0}
                      aria-label={`Mở vụ việc ${tx.id}`}
                      onClick={() => {
                        choose(tx.id);
                        navigateTo("queue");
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          choose(tx.id);
                          navigateTo("queue");
                        }
                      }}
                    >
                      <td>
                        <b>{tx.id}</b>
                      </td>
                      <td>{tx.senderName ?? "Khách hàng"}</td>
                      <td>{tx.note || "Giao dịch đáng ngờ"}</td>
                      <td>
                        <span
                          className={`ops-risk-badge ${tx.score >= 85 ? "critical" : tx.score >= 60 ? "high" : tx.score >= 35 ? "medium" : "low"}`}
                        >
                          {tx.score}
                        </span>
                      </td>
                      <td>{statusText(tx.status)}</td>
                      <td>{tx.created}</td>
                      <td>
                        <ChevronRight size={17} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {incidents.length === 0 && (
                <div className="ops-empty-state">
                  Chưa có vụ việc để hiển thị.
                </div>
              )}
            </div>
          </section>
          <section className="ops-card ops-threat-activity">
            <div className="ops-card-heading">
              <div>
                <h3>Đối tượng bị cảnh báo</h3>
              </div>
              <button onClick={() => navigateTo("threats")}>
                Xem tất cả <ChevronRight size={16} />
              </button>
            </div>
            {blacklist.length ? (
              blacklist.slice(0, 4).map((entry) => (
                <div className="ops-threat-entity" key={entry.id}>
                  <ShieldAlert size={17} />
                  <b>{entry.entity_value}</b>
                  <span>
                    {entry.status === "confirmed_blacklisted"
                      ? "Đã xác nhận"
                      : "Đang xác minh"}
                  </span>
                </div>
              ))
            ) : (
              <p>Chưa có dữ liệu cảnh báo.</p>
            )}
          </section>
        </section>
      )}
      {/* Danh sách đối tượng và số báo cáo trong cơ sở dữ liệu tình báo. */}
      {activePage === "threats" && (
        <section className="ops-card ops-page-table">
          <div className="ops-page-heading">
            <div>
              <h2>Tình báo gian lận</h2>
            </div>
          </div>
          <div className="ops-tools-grid">
            <form className="ops-tool-card" onSubmit={addManualBlacklist}>
              <h3>Thêm vào Threat Blacklist</h3>
              <div className="ops-tool-fields">
                <select
                  value={blType}
                  onChange={(e) => setBlType(e.target.value as EntityType)}
                >
                  <option value="bank_account">Số tài khoản</option>
                  <option value="phone">Số điện thoại</option>
                  <option value="url">Đường dẫn (URL)</option>
                </select>
                <input
                  required
                  value={blValue}
                  onChange={(e) => setBlValue(e.target.value)}
                  placeholder="STK / SĐT / URL nghi vấn"
                />
                <input
                  value={blPattern}
                  onChange={(e) => setBlPattern(e.target.value)}
                  placeholder="Mã kịch bản (VD: POLICE_IMPERSONATION)"
                />
                <button type="submit" disabled={blBusy}>
                  {blBusy ? "Đang lưu…" : "Thêm Blacklist"}
                </button>
              </div>
            </form>
            <form className="ops-tool-card" onSubmit={runVerifyEntity}>
              <h3>Tra cứu Pháp nhân (VietQR MST &amp; PhishVN)</h3>
              <div className="ops-tool-fields">
                <input
                  value={verifyName}
                  onChange={(e) => setVerifyName(e.target.value)}
                  placeholder="Tên người nhận / Công ty (VD: CONG TY CO PHAN FPT)"
                />
                <input
                  value={verifyTaxCode}
                  onChange={(e) => setVerifyTaxCode(e.target.value)}
                  placeholder="Mã số thuế (VD: 0101248141)"
                />
                <input
                  value={verifyUrl}
                  onChange={(e) => setVerifyUrl(e.target.value)}
                  placeholder="URL cần kiểm tra (VD: http://thue-vn.xyz)"
                />
                <button type="submit" disabled={verifyBusy}>
                  {verifyBusy ? "Đang tra cứu…" : "Tra cứu Entity"}
                </button>
              </div>
              {verifyResult && (
                <div className="ops-verify-result">
                  <b>Phân loại: {verifyResult.recipient_entity_type}</b>
                  {verifyResult.tax_lookup && (
                    <p>
                      MST {verifyResult.tax_lookup.tax_code}:{" "}
                      {verifyResult.tax_lookup.found
                        ? `${verifyResult.tax_lookup.legal_name ?? ""} (${verifyResult.tax_lookup.status ?? ""})`
                        : verifyResult.tax_lookup.error ?? "Không tìm thấy MST"}
                    </p>
                  )}
                  {verifyResult.url_risk && (
                    <p>
                      PhishVN ({verifyResult.url_risk.risk_score}/100):{" "}
                      {verifyResult.url_risk.is_suspicious
                        ? `URL đáng ngờ (${verifyResult.url_risk.triggered_features.join(", ")})`
                        : "Chưa thấy dấu hiệu phishing"}
                    </p>
                  )}
                  {verifyResult.web_grounding_intel?.searched &&
                    verifyResult.web_grounding_intel.summary && (
                      <p>OSINT: {verifyResult.web_grounding_intel.summary}</p>
                    )}
                </div>
              )}
            </form>
          </div>
          <div className="ops-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ĐỐI TƯỢNG</th>
                  <th>LOẠI</th>
                  <th>SỐ BÁO CÁO</th>
                  <th>KIỂU LỪA ĐẢO</th>
                  <th>TRẠNG THÁI</th>
                </tr>
              </thead>
              <tbody>
                {blacklist
                  .filter((entry) =>
                    `${entry.entity_value} ${entry.scam_pattern}`
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <b>{entry.entity_value}</b>
                      </td>
                      <td>
                        {entry.entity_type === "url"
                          ? "Đường dẫn"
                          : entry.entity_type === "phone"
                            ? "Số điện thoại"
                            : "Tài khoản ngân hàng"}
                      </td>
                      <td>{entry.report_count}</td>
                      <td>{scamPatternText(entry.scam_pattern)}</td>
                      <td>
                        <span className="ops-threat-status">
                          {entry.status === "confirmed_blacklisted"
                            ? "Đã xác nhận"
                            : "Đang xác minh"}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {blacklist.length === 0 && (
              <div className="ops-empty-state">
                Chưa có dữ liệu cảnh báo từ máy chủ.
              </div>
            )}
          </div>
        </section>
      )}
      {/* Danh sách báo cáo lừa đảo và trạng thái xử lý liên quan. */}
      {activePage === "scams" && (
        <section className="ops-card ops-page-table">
          <div className="ops-page-heading">
            <div>
              <h2>Báo cáo lừa đảo</h2>
            </div>
          </div>
          <div className="ops-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>MÃ BÁO CÁO</th>
                  <th>NGƯỜI GỬI</th>
                  <th>KẾT LUẬN &amp; TÓM TẮT</th>
                  <th>RỦI RO</th>
                  <th>THỰC THỂ TRÍCH XUẤT</th>
                  <th>THỜI GIAN</th>
                </tr>
              </thead>
              <tbody>
                {scamReports
                  .filter((report) =>
                    `${report.report_id} ${report.submitted_by_name} ${report.summary} ${report.scam_category}`
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .map((report) => (
                    <tr key={report.report_id}>
                      <td>
                        <b>{report.report_id}</b>
                      </td>
                      <td>
                        {report.submitted_by_name}
                        {report.shared_to_family ? " · Chia sẻ gia đình" : ""}
                      </td>
                      <td>
                        <b>{report.verdict}</b> — {report.summary}
                      </td>
                      <td>
                        <span
                          className={`ops-risk-badge ${report.risk_score >= 85 ? "critical" : report.risk_score >= 60 ? "high" : "medium"}`}
                        >
                          {report.risk_score}
                        </span>
                      </td>
                      <td>
                        {[
                          ...report.extracted_entities.bank_accounts,
                          ...report.extracted_entities.phones,
                          ...report.extracted_entities.urls,
                        ].join(", ") || "—"}
                      </td>
                      <td>
                        {new Date(report.created_at).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {scamReports.length === 0 && (
              <div className="ops-empty-state">Chưa có báo cáo lừa đảo nào được gửi.</div>
            )}
          </div>
        </section>
      )}
      {/* Trợ lý AI: khung hội thoại bên trái, ngữ cảnh vụ việc bên phải. */}
      {activePage === "copilot" && (
        <section className="ops-copilot-layout">
          <div className="ops-card ops-copilot-chat">
            <div className="ops-chat-heading">
              <span className="ops-chat-avatar">
                <Sparkles size={18} />
              </span>
              <div>
                <h2>Trợ lý vận hành AI</h2>
                <span>Đang hỗ trợ vụ việc {selected?.id ?? "chưa chọn"}</span>
              </div>
              <button
                type="button"
                className="ops-chat-new"
                disabled={
                  !selected || currentChat.length === 0 || copilotLoading
                }
                onClick={() => {
                  if (selected)
                    setCopilotMessages((messages) =>
                      messages.filter(
                        (message) => message.txId !== selected.id,
                      ),
                    );
                }}
              >
                Cuộc trò chuyện mới
              </button>
              <span className="ops-chat-online">
                <i /> {apiConnected ? "API đã kết nối" : "API chưa kết nối"}
              </span>
            </div>
            <div
              className="ops-chat-messages"
              ref={chatLogRef}
              aria-live="polite"
              aria-label="Lịch sử trò chuyện với trợ lý AI"
            >
              {!selected && (
                <div className="ops-chat-empty">
                  <span className="ops-chat-empty-icon">
                    <Sparkles size={24} />
                  </span>
                  <div className="ops-chat-empty-copy">
                    <b>
                      {incidents.length
                        ? "Chọn vụ việc cần phân tích"
                        : "Chưa có vụ việc cần xử lý"}
                    </b>
                    <span>
                      {incidents.length
                        ? "Chọn một hồ sơ trong hàng đợi để AI phân tích trên dữ liệu thực tế."
                        : "Khi có cảnh báo mới, bạn có thể dùng trợ lý để rà soát rủi ro và xác định bước xử lý."}
                    </span>
                  </div>
                  <div className="ops-chat-capabilities">
                    <article>
                      <ShieldAlert size={17} />
                      <span>
                        <b>Đánh giá rủi ro</b>
                        <small>Giải thích điểm số và dấu hiệu đáng ngờ</small>
                      </span>
                    </article>
                    <article>
                      <FileSearch size={17} />
                      <span>
                        <b>Đối chiếu thông tin</b>
                        <small>Tóm tắt giao dịch và cảnh báo liên quan</small>
                      </span>
                    </article>
                    <article>
                      <Check size={17} />
                      <span>
                        <b>Đề xuất bước tiếp theo</b>
                        <small>Hỗ trợ nhân viên xử lý nhất quán</small>
                      </span>
                    </article>
                  </div>
                  <button type="button" onClick={() => navigateTo("queue")}>
                    {incidents.length ? "Chọn vụ việc" : "Mở hàng đợi vụ việc"}
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
              {selected && currentChat.length === 0 && (
                <article className="ops-chat-message assistant">
                  <span className="ops-chat-message-avatar">
                    <Sparkles size={14} />
                  </span>
                  <div>
                    <b>Trợ lý Waterpeach</b>
                    <p>
                      Tôi đã nạp ngữ cảnh vụ việc {selected.id}. Bạn có thể hỏi
                      về điểm rủi ro, dấu hiệu gian lận hoặc bước xử lý phù hợp.
                    </p>
                  </div>
                </article>
              )}
              {currentChat.map((message) => (
                <article
                  className={`ops-chat-message ${message.role}${message.error ? " error" : ""}`}
                  key={message.id}
                >
                  {message.role === "assistant" && (
                    <span className="ops-chat-message-avatar">
                      <Sparkles size={14} />
                    </span>
                  )}
                  <div className="ops-chat-bubble">
                    {message.role === "assistant" && (
                      <b>
                        {message.usedFallback === undefined
                          ? "Trợ lý Waterpeach"
                          : message.usedFallback
                            ? "Trợ lý Waterpeach · Chế độ dự phòng"
                            : "Gemini · Trợ lý Waterpeach"}
                      </b>
                    )}
                    <p>{message.content}</p>
                    {message.detail && <small>{message.detail}</small>}
                  </div>
                </article>
              ))}
              {copilotLoading && (
                <article className="ops-chat-message assistant">
                  <span className="ops-chat-message-avatar">
                    <Sparkles size={14} />
                  </span>
                  <div className="ops-chat-bubble">
                    <b>Trợ lý Waterpeach</b>
                    <p className="ops-chat-typing">
                      Đang phân tích vụ việc<span>…</span>
                    </p>
                  </div>
                </article>
              )}
            </div>
            <form className="ops-chat-composer" onSubmit={askCopilot}>
              <textarea
                value={copilotQuestion}
                onChange={(event) => setCopilotQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={
                  selected
                    ? "Nhập câu hỏi về vụ việc…"
                    : "Chọn vụ việc trước khi trò chuyện"
                }
                rows={2}
                disabled={!selected || copilotLoading}
                aria-label="Tin nhắn gửi trợ lý AI"
              />
              <button
                className="ops-primary-action"
                type="submit"
                disabled={
                  !selected || !copilotQuestion.trim() || copilotLoading
                }
                aria-label="Gửi tin nhắn"
              >
                {copilotLoading ? "Đang gửi…" : "Gửi"}
                <ChevronRight size={16} />
              </button>
              <small>Enter để gửi · Shift + Enter để xuống dòng</small>
            </form>
          </div>
          <aside className="ops-card ops-copilot-context">
            <h3>Ngữ cảnh vụ việc</h3>
            {selected ? (
              <>
                <b>{selected.recipient}</b>
                <p>
                  {selected.id} · {fmt(selected.amount)}
                </p>
                <p>{selected.reason}</p>
                <span
                  className={`ops-risk-badge ${selected.score >= 85 ? "critical" : selected.score >= 60 ? "high" : selected.score >= 35 ? "medium" : "low"}`}
                >
                  Rủi ro {selected.score}/100
                </span>
                <h3>Phản hồi gia đình</h3>
                <p>
                  {selected.decision === "flag_scam"
                    ? "Đã báo có dấu hiệu lừa đảo"
                    : selected.decision === "approve_safe"
                      ? "Đã xác nhận an toàn"
                      : selected.decision === "hold_verify"
                        ? "Yêu cầu xác minh thêm"
                        : "Đang chờ phản hồi"}
                </p>
              </>
            ) : (
              <div className="ops-copilot-context-empty">
                <p>
                  Chọn hồ sơ trong hàng đợi để xem thông tin giao dịch, mức rủi
                  ro và phản hồi gia đình tại đây.
                </p>
                <ol>
                  <li>Chọn một vụ việc đang mở</li>
                  <li>Đặt câu hỏi về dấu hiệu rủi ro</li>
                  <li>Rà soát đề xuất trước khi thao tác</li>
                </ol>
                <button
                  className="ops-context-link"
                  onClick={() => navigateTo("queue")}
                >
                  Xem hàng đợi <ChevronRight size={15} />
                </button>
              </div>
            )}
          </aside>
        </section>
      )}
      {/* Báo cáo xử lý: KPI và tổng hợp phân bố mức rủi ro. */}
      {activePage === "reports" && (
        <section className="ops-reports">
          <div className="ops-page-heading">
            <div>
              <h2>Báo cáo xử lý vụ việc</h2>
            </div>
          </div>
          <div className="ops-kpi-grid reports-kpis">
            {[
              ["Tổng số vụ việc", incidents.length],
              [
                "Gian lận đã xác nhận",
                incidents.filter((tx) => tx.decision === "flag_scam").length + (opsStats?.auto_resolved_count ?? 0),
              ],
              [
                "Đã xác nhận an toàn",
                incidents.filter((tx) => tx.decision === "approve_safe").length,
              ],
              [
                "Giao dịch đã chặn",
                data.transactions.filter((tx) => tx.status === "blocked")
                  .length,
              ],
            ].map(([label, value]) => (
              <article className="ops-kpi" key={label as string}>
                <span className="ops-kpi-label">{label as string}</span>
                <b>{value as number}</b>
              </article>
            ))}
          </div>
          <section className="ops-card">
            <div className="ops-card-heading">
              <div>
                <h3>Phân bố điểm rủi ro</h3>
              </div>
            </div>
            {["Nghiêm trọng", "Cao", "Trung bình", "Thấp"].map(
              (risk, index) => {
                const n = incidents.filter((tx) =>
                  index === 0
                    ? tx.score >= 85
                    : index === 1
                      ? tx.score >= 60 && tx.score < 85
                      : index === 2
                        ? tx.score >= 35 && tx.score < 60
                        : tx.score < 35,
                ).length;
                return (
                  <div className="ops-risk-row" key={risk}>
                    <span>{risk}</span>
                    <div>
                      <i
                        className={`risk-bar ${["critical", "high", "medium", "low"][index]}`}
                        style={{
                          width: `${incidents.length ? Math.max(4, (n / incidents.length) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <b>{n}</b>
                  </div>
                );
              },
            )}
          </section>
        </section>
      )}
      {/* Hàng đợi: bộ lọc, danh sách vụ việc và hồ sơ chi tiết đang chọn. */}
      {activePage === "queue" && (
        <>
          <div className="ops-stats">
            <div>
              <span className="stat-label">TỔNG VỤ VIỆC</span>
              <b>{count}</b>
            </div>
            <div>
              <span className="stat-label">ĐANG CHỜ</span>
              <b>
                {incidents.filter((tx) => tx.status === "cooling_off").length}
              </b>
            </div>
            <div>
              <span className="stat-label">NGHIÊM TRỌNG</span>
              <b className="stat-red">
                {incidents.filter((tx) => tx.score >= 85).length}
              </b>
            </div>
            <div>
              <span className="stat-label">RỦI RO CAO</span>
              <b>
                {
                  incidents.filter((tx) => tx.score >= 60 && tx.score < 85)
                    .length
                }
              </b>
            </div>
            <div>
              <span className="stat-label">ĐÃ XỬ LÝ</span>
              <b className="stat-green">
                {
                  incidents.filter(
                    (tx) =>
                      tx.status === "blocked" ||
                      tx.status === "released" ||
                      tx.status === "completed",
                  ).length
                }
              </b>
            </div>
          </div>
          <div className="ops-grid">
            {/* Danh sách sự cố: lọc trạng thái, mức rủi ro và từ khóa. */}
            <section className="queue-panel" id="ops-queue">
              <div className="queue-head">
                <div>
                  <h2>Hàng đợi ưu tiên</h2>
                </div>
                <span className="queue-count">{filtered.length} VỤ VIỆC</span>
              </div>
              <div className="queue-tools">
                <div
                  className="filter-tabs"
                  aria-label="Lọc trạng thái vụ việc"
                >
                  {[
                    ["all", "Tất cả"],
                    ["active", "Đang mở"],
                    ["closed", "Đã xử lý"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      className={filter === id ? "selected" : ""}
                      onClick={() => setFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Lọc theo mức rủi ro"
                  value={riskFilter}
                  onChange={(event) => setRiskFilter(event.target.value)}
                >
                  <option value="all">Tất cả mức rủi ro</option>
                  <option value="critical">Nghiêm trọng</option>
                  <option value="high">Cao</option>
                  <option value="medium">Trung bình</option>
                  <option value="low">Thấp</option>
                </select>
                <label className="search-box">
                  <Search size={15} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm vụ việc…"
                  />
                </label>
              </div>
              <div className="incident-list">
                {filtered.map((tx) => (
                  <button
                    key={tx.id}
                    className={`incident-row ${selected?.id === tx.id ? "chosen" : ""}`}
                    onClick={() => choose(tx.id)}
                  >
                    <span
                      className={`incident-severity ${tx.score > 85 ? "sev-critical" : tx.score > 60 ? "sev-high" : "sev-low"}`}
                    >
                      {tx.score}
                    </span>
                    <span className="incident-info">
                      <b>{tx.recipient}</b>
                      <small>
                        {tx.id} · {tx.senderName} · {tx.created}
                      </small>
                      <span className="incident-reason">
                        {tx.note || "Chuyển khoản người nhận mới"}
                      </span>
                    </span>
                    <span className="incident-tail">
                      <b>{fmt(tx.amount)}</b>
                      <small className={tx.status}>
                        {statusText(tx.status)}
                      </small>
                      <ChevronDown size={14} />
                    </span>
                  </button>
                ))}
                {filtered.length === 0 && (
                  <div className="queue-empty">
                    Không tìm thấy vụ việc phù hợp.
                  </div>
                )}
              </div>
              <div className="queue-footer">
                <span>
                  <span className="live-dot" /> Dữ liệu vụ việc được tải trực
                  tiếp từ máy chủ
                </span>
                <button onClick={() => setQuery("")}>Xóa bộ lọc</button>
              </div>
            </section>
            {/* Hồ sơ chi tiết: phân tích AI, diễn biến, bằng chứng và hành động chặn. */}
            <section className="case-panel" id="ops-case">
              {selected ? (
                <>
                  <div className="case-title">
                    <div>
                      <span className="case-label">
                        <Sparkles size={13} /> TÓM TẮT VỤ VIỆC BẰNG AI
                      </span>
                      <h2>{selected?.recipient ?? "Chưa chọn vụ việc"}</h2>
                      <p>
                        {selected?.id} · {selected?.created} · {selected?.senderName}, {selected?.ageGroup}
                      </p>
                    </div>
                    <button
                      className="more-btn"
                      aria-label="Tùy chọn"
                      onClick={() =>
                        setTab(tab === "brief" ? "evidence" : "brief")
                      }
                    >
                      <Menu size={18} />
                    </button>
                  </div>
                  <div className="case-tabs">
                    {[
                      ["brief", "Tổng hợp AI"],
                      ["timeline", "Diễn biến"],
                      ["evidence", "Tình báo gian lận"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        className={tab === id ? "active" : ""}
                        onClick={() => setTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {tab === "brief" && (
                    <>
                      <div className="score-banner">
                        <div className="score-ring">
                          <b>{selected?.score ?? 0}</b>
                          <small>/100</small>
                        </div>
                        <div>
                          <span className="critical-tag">
                            <i />{" "}
                            {selected?.score != null && selected.score >= 85
                              ? "RỦI RO NGHIÊM TRỌNG"
                              : selected?.score != null && selected.score >= 60
                                ? "RỦI RO CAO"
                                : selected?.score != null &&
                                    selected.score >= 35
                                  ? "RỦI RO TRUNG BÌNH"
                                  : "RỦI RO THẤP"}
                          </span>
                          <p>
                            Độ tin cậy phân tích{" "}
                            <b>
                              {incidentBrief
                                ? `${Math.round(incidentBrief.confidence_score * 100)}%`
                                : "—"}
                            </b>
                          </p>
                        </div>
                        <span className="brief-ai">
                          <Sparkles size={14} /> AI ĐÃ PHÂN TÍCH
                        </span>
                      </div>
                      <div className="brief-block">
                        <div className="block-heading">
                          <Sparkles size={15} /> TÓM TẮT VỤ VIỆC{" "}
                          <span>DO AI TẠO</span>
                        </div>
                        <p>
                          {incidentBrief && incidentBrief.tx_id === selected?.id
                            ? incidentBrief.case_summary
                            : selected?.reason ||
                              "Đang tải phân tích từ máy chủ…"}
                        </p>
                      </div>
                      <div className="case-facts">
                        <div>
                          <small>SỐ TIỀN</small>
                          <b>{fmt(selected?.amount ?? 0)}</b>
                        </div>
                        <div>
                          <small>TÀI KHOẢN NHẬN</small>
                          <b>{selected?.account ?? "—"}</b>
                        </div>
                        <div>
                          <small>NGÂN HÀNG</small>
                          <b>{selected?.bank ?? "—"}</b>
                        </div>
                        <div>
                          <small>PHẢN HỒI GIA ĐÌNH</small>
                          <b
                            className={
                              selected?.decision === "flag_scam"
                                ? "text-danger"
                                : ""
                            }
                          >
                            {selected?.decision === "flag_scam"
                              ? "ĐÃ BÁO LỪA ĐẢO"
                              : selected?.decision === "approve_safe"
                                ? "ĐÃ XÁC NHẬN AN TOÀN"
                                : selected?.decision === "hold_verify"
                                  ? "YÊU CẦU XÁC MINH THÊM"
                                  : "ĐANG CHỜ"}
                          </b>
                        </div>
                      </div>
                      <div className="copilot-block">
                        <div className="block-heading">
                          <MessageCircle size={15} /> TRỢ LÝ HỖ TRỢ TRẤN AN{" "}
                          <span>
                            {selected?.ageGroup === "under_18" ||
                            selected?.ageGroup === "18_25_student"
                              ? "CHO KHÁCH HÀNG TRẺ"
                              : selected?.ageGroup === "26_55_adult"
                                ? "CHO KHÁCH HÀNG TRƯỞNG THÀNH"
                                : "CHO KHÁCH HÀNG 55+"}
                          </span>
                        </div>
                        {incidentBrief && incidentBrief.tx_id === selected?.id && (
                          <p className="ops-psych-state">
                            <b>Tâm lý nạn nhân:</b>{" "}
                            {incidentBrief.deescalation_copilot.victim_psychological_state}
                          </p>
                        )}
                        <textarea
                          value={script}
                          onChange={(e) => setScript(e.target.value)}
                          rows={3}
                        />
                        <div className="copilot-actions">
                          <button
                            className="copy-btn"
                            onClick={() => {
                              void navigator.clipboard?.writeText(script);
                              setCopied(true);
                              window.setTimeout(() => setCopied(false), 1500);
                            }}
                          >
                            {copied ? (
                              <Check size={14} />
                            ) : (
                              <FileSearch size={14} />
                            )}{" "}
                            {copied ? "Đã sao chép" : "Sao chép kịch bản"}
                          </button>
                          <button
                            className="refresh-btn"
                            onClick={() => {
                              if (
                                incidentBrief &&
                                incidentBrief.tx_id === selected?.id
                              ) {
                                setScript(
                                  incidentBrief.deescalation_copilot.call_script,
                                );
                              }
                            }}
                          >
                            ↻ Khôi phục gợi ý AI
                          </button>
                        </div>
                        {incidentBrief && incidentBrief.tx_id === selected?.id && (
                          <div className="ops-copilot-extras">
                            <div className="ops-sms-box">
                              <b>SMS hướng dẫn khách hàng</b>
                              <p>{incidentBrief.deescalation_copilot.guidance_sms}</p>
                            </div>
                            {incidentBrief.deescalation_copilot.verification_questions
                              .length > 0 && (
                              <div className="ops-questions-box">
                                <b>Câu hỏi xác minh đề xuất</b>
                                <ul>
                                  {incidentBrief.deescalation_copilot.verification_questions.map(
                                    (question) => (
                                      <li key={question}>{question}</li>
                                    ),
                                  )}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  {tab === "timeline" && (
                    <div className="timeline">
                      {[
                        [
                          "10:42",
                          "Hệ thống phát hiện giao dịch rủi ro",
                          "AI chấm điểm 94/100 · RỦI RO NGHIÊM TRỌNG",
                        ],
                        [
                          "10:42",
                          "Giao dịch chuyển sang tạm giữ",
                          "Cơ chế tạm giữ an toàn đã được kích hoạt",
                        ],
                        [
                          "10:43",
                          "Thông báo gửi tới Anh Nam",
                          "Đang chờ xác minh từ gia đình",
                        ],
                        [
                          "—",
                          "Fraud Ops tiếp nhận vụ việc",
                          "Chờ nhân viên xử lý",
                        ],
                      ].map(([time, title, detail]) => (
                        <div className="timeline-item" key={title}>
                          <span>{time}</span>
                          <i />
                          <div>
                            <b>{title}</b>
                            <small>{detail}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {tab === "evidence" && (
                    <div className="threat-content">
                      <div className="threat-banner">
                        <ShieldAlert />
                        <div>
                          <b>Tình báo gian lận</b>
                          <small>
                            {incidentBrief
                              ? "Kết quả tra cứu từ máy chủ"
                              : "Đang tải dữ liệu"}
                          </small>
                        </div>
                      </div>
                      <div className="threat-row">
                        <span>STK NGÂN HÀNG</span>
                        <b>{selected?.account}</b>
                        <small>
                          {incidentBrief?.network_threat_intel
                            .blacklist_status === "confirmed_blacklisted"
                            ? "ĐÃ XÁC NHẬN CẢNH BÁO"
                            : incidentBrief?.network_threat_intel
                                  .blacklist_status === "suspected"
                              ? "ĐANG ĐƯỢC XÁC MINH"
                              : "Chưa có báo cáo trùng khớp"}
                        </small>
                      </div>
                      <div className="threat-row">
                        <span>PHƯƠNG THỨC</span>
                        <b>Giả danh cơ quan chức năng</b>
                        <small>
                          Số báo cáo trùng khớp:{" "}
                          {incidentBrief?.network_threat_intel
                            .matched_reports_count ?? "—"}
                        </small>
                      </div>
                      <div className="threat-row">
                        <span>HÀNH VI ĐÁNG NGỜ</span>
                        <b>{selected?.note}</b>
                        <small>
                          Tài khoản nhận mới · Yêu cầu chuyển tiền gấp
                        </small>
                      </div>
                      <div className="threat-note">
                        <LockKeyhole size={15} />
                        {incidentBrief?.network_threat_intel.matched_entities
                          .length
                          ? `Đối tượng trùng khớp: ${incidentBrief.network_threat_intel.matched_entities.join(", ")}`
                          : "Máy chủ chưa ghi nhận đối tượng trùng khớp."}
                      </div>
                    </div>
                  )}
                  <div className="containment">
                    <div>
                      <b>
                        <ShieldAlert size={16} /> Hành động ngăn chặn
                      </b>
                      <small>
                        Thao tác sẽ được gửi đến máy chủ và cập nhật cho các
                        phân hệ
                      </small>
                    </div>
                    <div className="ops-containment-actions">
                      <button
                        type="button"
                        onClick={() => setConfirmOpen(true)}
                        disabled={
                          !selected ||
                          actionLoading ||
                          (selected.status !== "cooling_off" &&
                            selected.status !== "blocked") ||
                          (selected.opsDecision ?? "pending") !== "pending"
                        }
                      >
                        <LockKeyhole size={15} /> Chặn & theo dõi
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!selected) return;
                          setActionLoading(true);
                          try {
                            await onOpsAction("release_transaction");
                          } finally {
                            setActionLoading(false);
                          }
                        }}
                        disabled={
                          !selected ||
                          actionLoading ||
                          (selected.status !== "cooling_off" &&
                            selected.status !== "blocked") ||
                          (selected.opsDecision ?? "pending") !== "pending"
                        }
                      >
                        <Check size={15} /> Mở khóa
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!selected) return;
                          setActionLoading(true);
                          try {
                            const res = await onOpsAction("export_report");
                            if (res) {
                              const blob = new Blob(
                                [JSON.stringify(res.incident_report, null, 2)],
                                { type: "application/json" },
                              );
                              const url = URL.createObjectURL(blob);
                              const link = document.createElement("a");
                              link.href = url;
                              link.download = `${res.incident_report.report_id}.json`;
                              link.click();
                              URL.revokeObjectURL(url);
                            }
                          } finally {
                            setActionLoading(false);
                          }
                        }}
                        disabled={!selected || actionLoading}
                      >
                        <FileText size={15} /> Xuất báo cáo
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="queue-empty ops-case-empty">
                  Chưa có vụ việc để xem.
                </div>
              )}
            </section>
          </div>
        </>
      )}
      {/* Điều hướng nhanh trên điện thoại tới hàng đợi, hồ sơ AI, cảnh báo và hồ sơ cá nhân. */}
      <nav
        className="workspace-bottom-nav ops-bottom-nav"
        aria-label="Điều hướng Fraud Ops"
      >
        <button onClick={() => navigateTo("queue")}>
          <Activity size={18} />
          <span>Hàng đợi</span>
        </button>
        <button
          onClick={() => {
            setTab("brief");
            navigateTo("queue");
          }}
        >
          <FileSearch size={18} />
          <span>Hồ sơ AI</span>
        </button>
        <button
          onClick={() => {
            setTab("evidence");
            navigateTo("threats");
          }}
        >
          <ShieldAlert size={18} />
          <span>Cảnh báo</span>
        </button>
        <button onClick={() => setProfileOpen(!profileOpen)}>
          <UserCircle2 size={18} />
          <span>Hồ sơ</span>
        </button>
      </nav>
      {/* Cài đặt tài khoản nhân viên Fraud Ops. */}
      {profileOpen && (
        <section className="ops-profile-popover" aria-label="Hồ sơ Fraud Ops">
          <div className="section-row">
            <div>
              <span className="eyebrow">TÀI KHOẢN NỘI BỘ</span>
              <h2>Hồ sơ Fraud Ops</h2>
              <p>Nhân viên vận hành</p>
            </div>
            <button
              className="ops-profile-close"
              aria-label="Đóng hồ sơ"
              onClick={() => setProfileOpen(false)}
            >
              <X size={18} />
            </button>
          </div>
          <OpsProfileSettings
            onLogout={logout}
            onInfo={setProfileSection}
          />
          {profileSection && (
            <p className="profile-inline-message">
              {profileSection === "Hồ sơ của tôi"
                ? `${currentUserName} · Nhân viên Fraud Ops.`
                : profileSection === "Bảo mật"
                  ? "Không chia sẻ thông tin đăng nhập và ghi chú xử lý vụ việc."
                  : profileSection === "Chính sách"
                    ? "Dữ liệu vụ việc chỉ được dùng cho mục đích bảo vệ khách hàng."
                    : "Tùy chọn này hiện chưa khả dụng."}
            </p>
          )}
        </section>
      )}
      {/* Hộp thoại xác nhận hành động chặn giao dịch. */}
      {confirmOpen && (
        <div className="ops-modal-backdrop" role="presentation">
          <section
            className="ops-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ops-confirm-title"
          >
            <button
              className="ops-modal-close"
              aria-label="Đóng xác nhận"
              onClick={() => setConfirmOpen(false)}
            >
              <X size={18} />
            </button>
            <span className="ops-confirm-icon">
              <ShieldAlert />
            </span>
            <h2 id="ops-confirm-title">Xác nhận chặn giao dịch</h2>
            <p>
              Vụ việc <b>{selected?.id}</b> sẽ được cập nhật trạng thái chặn
              trên máy chủ và tài khoản nhận được thêm vào danh sách cảnh báo.
              Chỉ xác nhận sau khi đã kiểm tra thông tin.
            </p>
            <div>
              <button onClick={() => setConfirmOpen(false)}>Hủy</button>
              <button
                className="danger-action"
                disabled={actionLoading || !selected}
                onClick={async () => {
                  if (!selected) return;
                  setActionLoading(true);
                  try {
                    const result = await onOpsAction("blacklist_recipient");
                    if (result) {
                      setConfirmOpen(false);
                      const refreshed = await request<BlacklistListResponse>("/ops/blacklist");
                      setBlacklist(refreshed.entries);
                    }
                  } finally {
                    setActionLoading(false);
                  }
                }}
              >
                {actionLoading ? "Đang xử lý…" : "Xác nhận chặn"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function OpsProfileSettings({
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
