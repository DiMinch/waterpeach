"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileSearch,
  FileText,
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
import { LogoutConfirmDialog } from "@/components/shared/logout-confirm-dialog";
import { FraudGraphCanvas } from "@/components/fraud-ops/fraud-graph-canvas";
import {
  appealStatusMeta,
  entityTypeLabel,
  verdictMeta,
} from "../workspace-utils";
import type {
  BlacklistAppealListResponse,
  BlacklistAppealOut,
  BlacklistCreateRequest,
  BlacklistEntry,
  BlacklistListResponse,
  EntityType,
  FraudGraphResponse,
  IncidentQueueResponse,
  IncidentBrief,
  IncidentSort,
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
const ageGroupLabel = (ageGroup?: string) =>
  ageGroup === "55_plus_senior"
    ? "Trên 55 tuổi"
    : ageGroup === "26_55_adult"
      ? "26–55 tuổi"
      : ageGroup === "18_25_student"
        ? "18–25 tuổi"
        : ageGroup === "under_18"
          ? "Dưới 18 tuổi"
          : (ageGroup ?? "Khách hàng");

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

const THREATS_PAGE_SIZE = 8;
const APPEALS_PAGE_SIZE = 5;
const SCAMS_PAGE_SIZE = 8;
const COPILOT_PAGE_SIZE = 8;

function filterAndSortIncidents(
  source: Tx[],
  opts: {
    statusFilter: string;
    riskFilter: string;
    sort: IncidentSort;
    searchQuery?: string;
  },
): Tx[] {
  const term = (opts.searchQuery ?? "").trim().toLowerCase();
  const matched = source.filter((tx) => {
    if (opts.statusFilter === "active") {
      const isPending =
        (tx.status === "cooling_off" || tx.status === "blocked") &&
        (tx.opsDecision ?? "pending") === "pending";
      if (!isPending) return false;
    } else if (opts.statusFilter === "auto_resolved") {
      if (tx.decision !== "approve_safe") return false;
    }

    if (opts.riskFilter !== "all") {
      if (opts.riskFilter === "critical" && tx.score < 85) return false;
      if (opts.riskFilter === "high" && (tx.score < 60 || tx.score >= 85)) return false;
      if (opts.riskFilter === "medium" && (tx.score < 35 || tx.score >= 60)) return false;
      if (opts.riskFilter === "low" && tx.score >= 35) return false;
    }

    if (term) {
      const hay = `${tx.id} ${tx.recipient} ${tx.senderName ?? ""} ${tx.account} ${tx.note}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  return [...matched].sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (opts.sort === "newest") {
      return timeB - timeA || b.score - a.score;
    }
    if (opts.sort === "oldest") {
      return timeA - timeB || b.score - a.score;
    }
    if (opts.sort === "risk_desc") {
      return b.score - a.score || timeB - timeA;
    }
    const aFlag = a.decision === "flag_scam" ? 0 : 1;
    const bFlag = b.decision === "flag_scam" ? 0 : 1;
    if (aFlag !== bFlag) return aFlag - bFlag;
    return b.score - a.score || timeB - timeA;
  });
}

type CopilotMessage = {
  id: string;
  txId: string;
  role: "assistant" | "user";
  content: string;
  detail?: string;
  error?: boolean;
  usedFallback?: boolean;
  suggestedFollowups?: string[];
};

function getDynamicCopilotPrompts(tx: Tx, chat: CopilotMessage[]): string[] {
  const asked = chat
    .filter((message) => message.role === "user")
    .map((message) => message.content.trim().toLowerCase());

  const latestAssistant = [...chat]
    .reverse()
    .find(
      (message) =>
        message.role === "assistant" &&
        !message.error &&
        (message.suggestedFollowups?.length ?? 0) > 0,
    );

  const collected: string[] = [];
  if (latestAssistant?.suggestedFollowups) {
    for (const suggestion of latestAssistant.suggestedFollowups) {
      const cleaned = suggestion.trim();
      if (
        cleaned &&
        !asked.includes(cleaned.toLowerCase()) &&
        !collected.includes(cleaned)
      ) {
        collected.push(cleaned);
      }
      if (collected.length === 3) break;
    }
  }

  const contextPool: string[] =
    tx.decision === "approve_safe"
      ? [
          "Cần kiểm tra điều kiện cuối nào trước khi mở khóa?",
          "Gợi ý nội dung xác nhận lại với người thân",
          "Tóm tắt ngắn gọn để lưu ghi chú false-positive",
          "Liệu tài khoản nhận có dấu hiệu rủi ro tiềm ẩn nào khác không?",
        ]
      : tx.decision === "flag_scam" || tx.score >= 85
        ? [
            "Cần kiểm tra gì trước khi chốt chặn & thêm Blacklist?",
            `Gợi ý kịch bản gọi trấn an ${tx.senderName ?? "khách hàng"}`,
            "Đánh giá độ rủi ro của tài khoản nhận này",
            "Tổng hợp lý do bằng chứng để xuất báo cáo tra soát",
          ]
        : [
            "Phân tích dấu hiệu lừa đảo chính trong vụ việc này",
            "Nên chặn hay mở khóa giao dịch này?",
            "Gợi ý 3 câu hỏi xác minh khi gọi điện cho khách hàng",
            "Có phương án xử lý thận trọng nào khác không?",
          ];

  for (const fallbackPrompt of contextPool) {
    if (collected.length >= 3) break;
    if (
      !asked.includes(fallbackPrompt.toLowerCase()) &&
      !collected.includes(fallbackPrompt)
    ) {
      collected.push(fallbackPrompt);
    }
  }

  return collected.slice(0, 3);
}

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
  const isProfilePage = routeSection === "profile";
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copilotQuestion, setCopilotQuestion] = useState("");
  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([]);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const [riskFilter, setRiskFilter] = useState("all");
  const [queueSort, setQueueSort] = useState<IncidentSort>("priority");
  const [incidentBrief, setIncidentBrief] = useState<IncidentBrief | null>(
    null,
  );
  const [blacklist, setBlacklist] = useState<BlacklistListResponse["entries"]>(
    [],
  );
  const [appeals, setAppeals] = useState<BlacklistAppealOut[]>([]);
  const [appealBusyId, setAppealBusyId] = useState<string | null>(null);
  const [fraudGraph, setFraudGraph] = useState<FraudGraphResponse | null>(null);
  const [graphWindowHours, setGraphWindowHours] = useState(168);
  const [graphFocusNodeId, setGraphFocusNodeId] = useState<string | null>(null);
  const [threatsExtraError, setThreatsExtraError] = useState("");
  const [threatsExtraLoading, setThreatsExtraLoading] = useState(false);
  const [threatTypeFilter, setThreatTypeFilter] = useState<"all" | EntityType>("all");
  const [threatStatusFilter, setThreatStatusFilter] = useState<
    "all" | "confirmed_blacklisted" | "suspected"
  >("all");
  const [threatQuery, setThreatQuery] = useState("");
  const [threatsPage, setThreatsPage] = useState(1);
  const [appealStatusFilter, setAppealStatusFilter] = useState<
    "all" | "pending" | "approved" | "rejected"
  >("all");
  const [appealsPage, setAppealsPage] = useState(1);
  const [scamReports, setScamReports] = useState<OpsScamReportItem[]>([]);
  const [scamVerdictFilter, setScamVerdictFilter] = useState<
    "all" | "HIGH_RISK_SCAM" | "SUSPICIOUS" | "SAFE"
  >("all");
  const [scamQuery, setScamQuery] = useState("");
  const [scamsPage, setScamsPage] = useState(1);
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
  const [copilotSearch, setCopilotSearch] = useState("");
  const [copilotFilter, setCopilotFilter] = useState("all");
  const [copilotRiskFilter, setCopilotRiskFilter] = useState("all");
  const [copilotSort, setCopilotSort] = useState<IncidentSort>("priority");
  const [copilotPage, setCopilotPage] = useState(1);
  const [actionLoading, setActionLoading] = useState(false);
  const [opsStats, setOpsStats] = useState<IncidentQueueResponse["stats"] | null>(null);
  const [queuePage, setQueuePage] = useState(1);
  const QUEUE_PAGE_SIZE = 8;
  const count = data.transactions.length;
  const [script, setScript] = useState(
    "Chào bác Minh, cháu là Linh từ bộ phận Bảo vệ Khách hàng. Giao dịch của bác đang được tạm giữ để bảo vệ tài sản. Bác vui lòng ngắt cuộc gọi hiện tại và gọi cho người thân bằng số đã lưu để xác minh nhé.",
  );
  const allIncidents = [...data.transactions].sort((a, b) => b.score - a.score);
  const searchTerm = query.trim().toLowerCase();
  const searchMatches = searchTerm
    ? allIncidents
        .filter((tx) =>
          `${tx.id} ${tx.recipient} ${tx.senderName ?? ""} ${tx.account} ${tx.note}`
            .toLowerCase()
            .includes(searchTerm),
        )
        .slice(0, 6)
    : [];
  const sortedFiltered = filterAndSortIncidents(incidents, {
    statusFilter: "all",
    riskFilter,
    sort: queueSort,
  });
  const totalQueuePages = Math.max(
    1,
    Math.ceil(sortedFiltered.length / QUEUE_PAGE_SIZE),
  );
  const safeQueuePage = Math.min(queuePage, totalQueuePages);
  const queueStartIndex = (safeQueuePage - 1) * QUEUE_PAGE_SIZE;
  const paginatedIncidents = sortedFiltered.slice(
    queueStartIndex,
    queueStartIndex + QUEUE_PAGE_SIZE,
  );

  const copilotMatchedIncidents = filterAndSortIncidents(allIncidents, {
    statusFilter: copilotFilter,
    riskFilter: copilotRiskFilter,
    sort: copilotSort,
    searchQuery: copilotSearch,
  });
  const totalCopilotPages = Math.max(
    1,
    Math.ceil(copilotMatchedIncidents.length / COPILOT_PAGE_SIZE),
  );
  const safeCopilotPage = Math.min(copilotPage, totalCopilotPages);
  const copilotStartIndex = (safeCopilotPage - 1) * COPILOT_PAGE_SIZE;
  const paginatedCopilotIncidents = copilotMatchedIncidents.slice(
    copilotStartIndex,
    copilotStartIndex + COPILOT_PAGE_SIZE,
  );

  const filteredBlacklist = blacklist.filter((entry) => {
    if (threatTypeFilter !== "all" && entry.entity_type !== threatTypeFilter) return false;
    if (threatStatusFilter !== "all" && entry.status !== threatStatusFilter) return false;
    const term = threatQuery.trim().toLowerCase();
    if (term) {
      const hay = `${entry.entity_value} ${entry.scam_pattern} ${scamPatternText(entry.scam_pattern)}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });
  const totalThreatsPages = Math.max(
    1,
    Math.ceil(filteredBlacklist.length / THREATS_PAGE_SIZE),
  );
  const safeThreatsPage = Math.min(threatsPage, totalThreatsPages);
  const threatsStartIndex = (safeThreatsPage - 1) * THREATS_PAGE_SIZE;
  const paginatedBlacklist = filteredBlacklist.slice(
    threatsStartIndex,
    threatsStartIndex + THREATS_PAGE_SIZE,
  );

  const filteredAppeals = appeals.filter(
    (appeal) => appealStatusFilter === "all" || appeal.status === appealStatusFilter,
  );
  const totalAppealsPages = Math.max(
    1,
    Math.ceil(filteredAppeals.length / APPEALS_PAGE_SIZE),
  );
  const safeAppealsPage = Math.min(appealsPage, totalAppealsPages);
  const appealsStartIndex = (safeAppealsPage - 1) * APPEALS_PAGE_SIZE;
  const paginatedAppeals = filteredAppeals.slice(
    appealsStartIndex,
    appealsStartIndex + APPEALS_PAGE_SIZE,
  );

  const filteredScamReports = scamReports.filter((report) => {
    if (scamVerdictFilter !== "all" && report.verdict !== scamVerdictFilter) return false;
    const term = scamQuery.trim().toLowerCase();
    if (term) {
      const hay = `${report.report_id} ${report.submitted_by_name} ${report.summary} ${report.scam_category} ${verdictMeta(report.verdict).label}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });
  const totalScamsPages = Math.max(
    1,
    Math.ceil(filteredScamReports.length / SCAMS_PAGE_SIZE),
  );
  const safeScamsPage = Math.min(scamsPage, totalScamsPages);
  const scamsStartIndex = (safeScamsPage - 1) * SCAMS_PAGE_SIZE;
  const paginatedScamReports = filteredScamReports.slice(
    scamsStartIndex,
    scamsStartIndex + SCAMS_PAGE_SIZE,
  );
  const currentChat = copilotMessages.filter(
    (message) => message.txId === selected?.id,
  );

  function openCopilotForTx(txId: string) {
    choose(txId);
    router.push(`/fraud-ops/copilot?tx=${encodeURIComponent(txId)}`);
    setSidebarOpen(false);
  }

  function exportFormattedExcelReport() {
    const xmlEscape = (val: string | number) =>
      String(val)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
    const riskLevelLabel = (score: number) =>
      score >= 85
        ? "Nghiêm trọng"
        : score >= 60
          ? "Cao"
          : score >= 35
            ? "Trung bình"
            : "Thấp";
    const riskStyleId = (score: number) =>
      score >= 85
        ? "sRiskCritical"
        : score >= 60
          ? "sRiskHigh"
          : score >= 35
            ? "sRiskMedium"
            : "sRiskLow";
    const decisionText = (decision: Tx["decision"]) =>
      decision === "flag_scam"
        ? "Báo lừa đảo"
        : decision === "approve_safe"
          ? "Xác nhận an toàn"
          : decision === "hold_verify"
            ? "Cần xác minh thêm"
            : "Đang chờ";

    const totalVnd = allIncidents.reduce((sum, tx) => sum + tx.amount, 0);
    const blockedOrFlagged = allIncidents.filter(
      (tx) => tx.status === "blocked" || tx.decision === "flag_scam",
    );
    const protectedVnd = blockedOrFlagged.reduce((sum, tx) => sum + tx.amount, 0);
    const resolvedTxs = allIncidents.filter(
      (tx) =>
        tx.status === "blocked" ||
        tx.status === "released" ||
        tx.status === "completed",
    );
    const resolutionRatio = allIncidents.length
      ? resolvedTxs.length / allIncidents.length
      : 0;
    const safeResolvedCount =
      allIncidents.filter(
        (tx) => tx.decision === "approve_safe" || tx.status === "released",
      ).length + (opsStats?.auto_resolved_count ?? 0);
    const highRiskBacklog = allIncidents.filter(
      (tx) => tx.status === "cooling_off" && tx.score >= 60,
    );
    const backlogVnd = highRiskBacklog.reduce((sum, tx) => sum + tx.amount, 0);
    const exportedAt = new Date().toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    });

    const summaryBreakdown = [
      ["Đang tạm giữ chờ xử lý", allIncidents.filter((tx) => tx.status === "cooling_off")],
      ["Đã chặn gian lận", allIncidents.filter((tx) => tx.status === "blocked")],
      ["Đã mở khóa an toàn", allIncidents.filter((tx) => tx.status === "released")],
      ["Hoàn tất bình thường", allIncidents.filter((tx) => tx.status === "completed")],
    ] as const;

    const detailRowsXml = allIncidents
      .map(
        (tx) => `<Row ss:Height="22">
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(tx.id)}</Data></Cell>
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(tx.senderName ?? "Khách hàng")}</Data></Cell>
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(tx.recipient)}</Data></Cell>
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(tx.account)}</Data></Cell>
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(tx.bank)}</Data></Cell>
          <Cell ss:StyleID="sCurrency"><Data ss:Type="Number">${tx.amount}</Data></Cell>
          <Cell ss:StyleID="sScore"><Data ss:Type="Number">${tx.score}</Data></Cell>
          <Cell ss:StyleID="${riskStyleId(tx.score)}"><Data ss:Type="String">${xmlEscape(riskLevelLabel(tx.score))}</Data></Cell>
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(statusText(tx.status))}</Data></Cell>
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(decisionText(tx.decision))}</Data></Cell>
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(tx.created)}</Data></Cell>
        </Row>`,
      )
      .join("\n");

    const breakdownXml = summaryBreakdown
      .map(([label, list]) => {
        const sumVnd = list.reduce((s, tx) => s + tx.amount, 0);
        const ratio = allIncidents.length ? list.length / allIncidents.length : 0;
        return `<Row ss:Height="22">
          <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(label)}</Data></Cell>
          <Cell ss:StyleID="sScore"><Data ss:Type="Number">${list.length}</Data></Cell>
          <Cell ss:StyleID="sCurrency"><Data ss:Type="Number">${sumVnd}</Data></Cell>
          <Cell ss:StyleID="sPercent"><Data ss:Type="Number">${ratio.toFixed(4)}</Data></Cell>
        </Row>`;
      })
      .join("\n");

    const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Alignment ss:Vertical="Center"/>
      <Font ss:FontName="Arial" ss:Size="10" ss:Color="#172B4D"/>
    </Style>
    <Style ss:ID="sTitle">
      <Font ss:FontName="Arial" ss:Size="14" ss:Bold="1" ss:Color="#1E40AF"/>
    </Style>
    <Style ss:ID="sMeta">
      <Font ss:FontName="Arial" ss:Size="10" ss:Italic="1" ss:Color="#64748B"/>
    </Style>
    <Style ss:ID="sHeader">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1E3A8A"/>
      </Borders>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1E40AF" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="sCell">
      <Alignment ss:Vertical="Center" ss:WrapText="1"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
      </Borders>
    </Style>
    <Style ss:ID="sCurrency">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
      </Borders>
      <NumberFormat ss:Format="#,##0&quot; ₫&quot;"/>
    </Style>
    <Style ss:ID="sPercent">
      <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
      </Borders>
      <NumberFormat ss:Format="0.0%"/>
    </Style>
    <Style ss:ID="sScore">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
      </Borders>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1"/>
    </Style>
    <Style ss:ID="sRiskCritical">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#B91C1C"/>
      <Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="sRiskHigh">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#C2410C"/>
      <Interior ss:Color="#FFEDD5" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="sRiskMedium">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#A16207"/>
      <Interior ss:Color="#FEF9C3" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="sRiskLow">
      <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
      <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders>
      <Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#15803D"/>
      <Interior ss:Color="#DCFCE7" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Tong quan hieu qua">
    <Table>
      <Column ss:Width="210"/>
      <Column ss:Width="110"/>
      <Column ss:Width="150"/>
      <Column ss:Width="100"/>
      <Row ss:Height="28">
        <Cell ss:StyleID="sTitle"><Data ss:Type="String">BÁO CÁO HIỆU QUẢ VẬN HÀNH &amp; PHÒNG CHỐNG GIAN LẬN WATERPEACH</Data></Cell>
      </Row>
      <Row ss:Height="20">
        <Cell ss:StyleID="sMeta"><Data ss:Type="String">Xuất lúc: ${xmlEscape(exportedAt)} · Người xuất: ${xmlEscape(currentUserName)}</Data></Cell>
      </Row>
      <Row ss:Height="10"/>
      <Row ss:Height="24">
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">CHỈ SỐ TÁC ĐỘNG</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">GIÁ TRỊ</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">DIỄN GIẢI</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="sCell"><Data ss:Type="String">Tài sản đã bảo vệ</Data></Cell>
        <Cell ss:StyleID="sCurrency"><Data ss:Type="Number">${protectedVnd}</Data></Cell>
        <Cell ss:StyleID="sCell"><Data ss:Type="String">${blockedOrFlagged.length} giao dịch rủi ro được ngăn chặn</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="sCell"><Data ss:Type="String">Tỷ lệ xử lý dứt điểm</Data></Cell>
        <Cell ss:StyleID="sPercent"><Data ss:Type="Number">${resolutionRatio.toFixed(4)}</Data></Cell>
        <Cell ss:StyleID="sCell"><Data ss:Type="String">${resolvedTxs.length}/${allIncidents.length} vụ việc đã đóng</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="sCell"><Data ss:Type="String">Xác minh an toàn (giảm báo nhầm FP)</Data></Cell>
        <Cell ss:StyleID="sScore"><Data ss:Type="Number">${safeResolvedCount}</Data></Cell>
        <Cell ss:StyleID="sCell"><Data ss:Type="String">Giao dịch hợp lệ được gia đình/Ops mở khóa</Data></Cell>
      </Row>
      <Row ss:Height="22">
        <Cell ss:StyleID="sCell"><Data ss:Type="String">Tồn đọng rủi ro cao cần xử lý</Data></Cell>
        <Cell ss:StyleID="sCurrency"><Data ss:Type="Number">${backlogVnd}</Data></Cell>
        <Cell ss:StyleID="sCell"><Data ss:Type="String">${highRiskBacklog.length} vụ việc điểm rủi ro &gt;= 60 đang hạ nhiệt</Data></Cell>
      </Row>
      <Row ss:Height="14"/>
      <Row ss:Height="24">
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">PHÂN TÍCH THEO TRẠNG THÁI</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">SỐ VỤ</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">TỔNG GIÁ TRỊ</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">TỶ LỆ</Data></Cell>
      </Row>
      ${breakdownXml}
      <Row ss:Height="22">
        <Cell ss:StyleID="sScore"><Data ss:Type="String">Tổng cộng</Data></Cell>
        <Cell ss:StyleID="sScore"><Data ss:Type="Number">${allIncidents.length}</Data></Cell>
        <Cell ss:StyleID="sCurrency"><Data ss:Type="Number">${totalVnd}</Data></Cell>
        <Cell ss:StyleID="sPercent"><Data ss:Type="Number">1</Data></Cell>
      </Row>
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Chi tiet vu viec">
    <Table>
      <Column ss:Width="115"/>
      <Column ss:Width="120"/>
      <Column ss:Width="150"/>
      <Column ss:Width="115"/>
      <Column ss:Width="115"/>
      <Column ss:Width="125"/>
      <Column ss:Width="80"/>
      <Column ss:Width="105"/>
      <Column ss:Width="125"/>
      <Column ss:Width="130"/>
      <Column ss:Width="120"/>
      <Row ss:Height="26">
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">MÃ VỤ VIỆC</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">KHÁCH HÀNG</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">NGƯỜI NHẬN</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">STK NHẬN</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">NGÂN HÀNG</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">SỐ TIỀN (VNĐ)</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">ĐIỂM RỦI RO</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">MỨC ĐỘ</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">TRẠNG THÁI</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">PHẢN HỒI GIA ĐÌNH</Data></Cell>
        <Cell ss:StyleID="sHeader"><Data ss:Type="String">THỜI GIAN</Data></Cell>
      </Row>
      ${detailRowsXml}
    </Table>
  </Worksheet>
</Workbook>`;

    const blob = new Blob([`\uFEFF${workbookXml}`], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "waterpeach-bao-cao-gian-lan.xls";
    link.click();
    URL.revokeObjectURL(url);
  }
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
      { authRole: "fraud_ops" },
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
    request<IncidentQueueResponse>("/ops/incidents", { authRole: "fraud_ops" }).then((queue) => {
      if (!cancelled) setOpsStats(queue.stats);
    }).catch((error: unknown) => {
      if (!cancelled) onError(error instanceof Error ? `Không tải được chỉ số hàng đợi: ${error.message}` : "Không tải được chỉ số hàng đợi.");
    });
    return () => { cancelled = true; };
  }, [activePage, apiConnected, incidents.length, onError]);
  useEffect(() => {
    if (activePage !== "copilot") return;
    const txParam = new URLSearchParams(window.location.search).get("tx");
    if (txParam) {
      choose(txParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage]);

  useEffect(() => {
    if (activePage !== "threats" && activePage !== "overview") return;
    let cancelled = false;
    request<BlacklistListResponse>("/ops/blacklist", { authRole: "fraud_ops" })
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

  function buildGraphPath(windowHrs: number, focusId: string | null) {
    const qs = new URLSearchParams({
      window_hours: String(windowHrs),
      max_nodes: "80",
    });
    if (focusId) {
      qs.set("focus_node_id", focusId);
    }
    return `/ops/fraud-graph?${qs.toString()}`;
  }

  function reloadThreatsExtras() {
    setThreatsExtraLoading(true);
    setThreatsExtraError("");
    Promise.all([
      request<BlacklistAppealListResponse>("/ops/appeals", { authRole: "fraud_ops" }),
      request<FraudGraphResponse>(buildGraphPath(graphWindowHours, graphFocusNodeId), {
        authRole: "fraud_ops",
      }),
    ])
      .then(([appealsRes, graphRes]) => {
        setAppeals(appealsRes.appeals);
        setFraudGraph(graphRes);
      })
      .catch((error: unknown) => {
        const msg =
          error instanceof Error && /404|not found/i.test(error.message)
            ? "API cục bộ chưa có endpoint /ops/appeals hoặc /ops/fraud-graph (404). Vui lòng khởi động lại server backend mới nhất."
            : error instanceof Error
              ? error.message
              : "Không thể tải dữ liệu đồ thị & khiếu nại.";
        setThreatsExtraError(msg);
      })
      .finally(() => {
        setThreatsExtraLoading(false);
      });
  }

  useEffect(() => {
    if (activePage !== "threats") return;
    let cancelled = false;
    Promise.all([
      request<BlacklistAppealListResponse>("/ops/appeals", { authRole: "fraud_ops" }),
      request<FraudGraphResponse>(buildGraphPath(graphWindowHours, graphFocusNodeId), {
        authRole: "fraud_ops",
      }),
    ])
      .then(([appealsRes, graphRes]) => {
        if (!cancelled) {
          setAppeals(appealsRes.appeals);
          setFraudGraph(graphRes);
          setThreatsExtraError("");
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const msg =
            error instanceof Error && /404|not found/i.test(error.message)
              ? "API cục bộ chưa có endpoint /ops/appeals hoặc /ops/fraud-graph (404). Vui lòng khởi động lại server backend mới nhất."
              : error instanceof Error
                ? error.message
                : "Không thể tải dữ liệu đồ thị & khiếu nại.";
          setThreatsExtraError(msg);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, data.transactions.length, graphWindowHours, graphFocusNodeId]);

  async function reviewMerchantAppeal(
    appealId: string,
    decision: "approve" | "reject",
  ) {
    if (appealBusyId) return;
    setAppealBusyId(appealId);
    try {
      const updated = await request<BlacklistAppealOut>(
        `/ops/appeals/${encodeURIComponent(appealId)}/review`,
        {
          method: "POST",
          authRole: "fraud_ops",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            review_notes:
              decision === "approve"
                ? "Đã đối chiếu MST/hồ sơ hợp lệ, gỡ khỏi Threat Blacklist."
                : "Chưa đủ căn cứ hợp lệ để gỡ cảnh báo.",
          }),
        },
      );
      setAppeals((prev) =>
        prev.map((a) => (a.appeal_id === appealId ? updated : a)),
      );
      if (decision === "approve") {
        const refreshed = await request<BlacklistListResponse>("/ops/blacklist", {
          authRole: "fraud_ops",
        });
        setBlacklist(refreshed.entries);
      }
    } catch (error) {
      onError(
        error instanceof Error
          ? `Không thể xử lý khiếu nại: ${error.message}`
          : "Không thể xử lý khiếu nại.",
      );
    } finally {
      setAppealBusyId(null);
    }
  }
  useEffect(() => {
    if (activePage !== "scams") return;
    let cancelled = false;
    request<OpsScamReportListResponse>("/ops/scam-reports", { authRole: "fraud_ops" })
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
        authRole: "fraud_ops",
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
        authRole: "fraud_ops",
        timeoutMs: 35000,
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

  async function sendCopilotQuestion(rawQuestion: string) {
    const question = rawQuestion.trim();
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
        authRole: "fraud_ops",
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
          suggestedFollowups: result.suggested_followups,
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

  async function askCopilot(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendCopilotQuestion(copilotQuestion);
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
          ["profile", "Hồ sơ", UserCircle2],
        ].map(([key, label, Icon]) => {
          const ItemIcon = Icon as typeof Activity;
          const isProfile = key === "profile";
          return (
            <button
              key={key as string}
              className={`ops-side-link ${activePage === key || (isProfile && isProfilePage) ? "active" : ""}`}
              aria-current={!isProfile && activePage === key ? "page" : undefined}
              onClick={() => {
                if (isProfile) {
                  setSidebarOpen(false);
                  router.push("/fraud-ops/profile");
                  return;
                }
                navigateTo(key as string);
              }}
            >
              <ItemIcon size={19} />
              <span>{label as string}</span>
              {key === "queue" && allIncidents.length > 0 && (
                <b>{allIncidents.length}</b>
              )}
            </button>
          );
        })}
        <div className="ops-sidebar-bottom">
          <div className="ops-system-status">
            <i />
            Hệ thống đang hoạt động
          </div>
          <Link
            href="#"
            className="ops-side-link"
            onClick={(event) => {
              event.preventDefault();
              setSidebarOpen(false);
              setLogoutConfirmOpen(true);
            }}
          >
            <LogOut size={19} />
            <span>Đăng xuất</span>
          </Link>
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
        <div className="ops-global-search">
          <label>
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setQueuePage(1);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && activePage !== "queue" && query.trim()) {
                  event.preventDefault();
                  navigateTo("queue");
                }
              }}
              placeholder="Tìm mã vụ việc, STK, tên khách hàng…"
            />
            {query && (
              <button
                type="button"
                className="ops-search-clear"
                aria-label="Xóa tìm kiếm"
                onClick={() => {
                  setQuery("");
                  setQueuePage(1);
                }}
              >
                <X size={14} />
              </button>
            )}
          </label>
          {searchTerm && activePage !== "queue" && (
            <div className="ops-search-results" role="region" aria-label="Kết quả tìm kiếm nhanh">
              <div className="ops-search-results-head">
                <span>Tìm trong toàn bộ vụ việc</span>
                <button
                  type="button"
                  onClick={() => navigateTo("queue")}
                  className="ops-context-link"
                >
                  Mở hàng đợi
                </button>
              </div>
              {searchMatches.length > 0 ? (
                searchMatches.map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    className="ops-search-item"
                    onClick={() => {
                      setFilter("all");
                      setRiskFilter("all");
                      choose(tx.id);
                      navigateTo("queue");
                    }}
                  >
                    <div>
                      <b>{tx.id} · {tx.recipient}</b>
                      <small>{tx.senderName ?? "Khách hàng"} · {tx.account} · {fmt(tx.amount)}</small>
                    </div>
                    <span
                      className={`ops-risk-badge ${tx.score >= 85 ? "critical" : tx.score >= 60 ? "high" : tx.score >= 35 ? "medium" : "low"}`}
                    >
                      {tx.score}đ
                    </span>
                  </button>
                ))
              ) : (
                <div className="ops-search-empty">Không tìm thấy vụ việc khớp “{query.trim()}”.</div>
              )}
            </div>
          )}
        </div>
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
      {!isProfilePage && activePage === "overview" && (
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
              ["Tổng số vụ việc", allIncidents.length, FileSearch],
              [
                "Rủi ro nghiêm trọng",
                allIncidents.filter((tx) => tx.score >= 85).length,
                ShieldAlert,
              ],
              [
                "Chờ xem xét",
                allIncidents.filter((tx) => tx.status === "cooling_off").length,
                Activity,
              ],
              [
                "Đã xác nhận gian lận",
                allIncidents.filter((tx) => tx.decision === "flag_scam").length,
                ShieldCheck,
              ],
              [
                "Giao dịch đã chặn",
                allIncidents.filter((tx) => tx.status === "blocked")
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
                <span>Toàn hệ thống</span>
              </div>
              {[
                [
                  "Nghiêm trọng",
                  allIncidents.filter((tx) => tx.score >= 85).length,
                  "critical",
                ],
                [
                  "Cao",
                  allIncidents.filter((tx) => tx.score >= 60 && tx.score < 85)
                    .length,
                  "high",
                ],
                [
                  "Trung bình",
                  allIncidents.filter((tx) => tx.score >= 35 && tx.score < 60)
                    .length,
                  "medium",
                ],
                ["Thấp", allIncidents.filter((tx) => tx.score < 35).length, "low"],
              ].map(([name, total, kind]) => (
                <div className="ops-risk-row" key={name as string}>
                  <span>{name as string}</span>
                  <div>
                    <i
                      className={`risk-bar ${kind}`}
                      style={{
                        width: `${allIncidents.length ? Math.max(4, (Number(total) / allIncidents.length) * 100) : 0}%`,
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
                {allIncidents.length
                  ? `${allIncidents.filter((tx) => tx.score >= 85).length} vụ việc có mức rủi ro cao hoặc nghiêm trọng đang cần theo dõi. Hãy mở Trợ lý AI hoặc Hàng đợi để rà soát và xác minh thông tin người nhận.`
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
                  {allIncidents.slice(0, 5).map((tx) => (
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
              {allIncidents.length === 0 && (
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
      {!isProfilePage && activePage === "threats" && (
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
                  <b>Phân loại: {entityTypeLabel(verifyResult.recipient_entity_type)}</b>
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
          <div className="ops-threats-toolbar">
            <select
              aria-label="Lọc theo loại thực thể"
              value={threatTypeFilter}
              onChange={(event) => {
                setThreatTypeFilter(event.target.value as "all" | EntityType);
                setThreatsPage(1);
              }}
            >
              <option value="all">Tất cả loại đối tượng</option>
              <option value="bank_account">Tài khoản ngân hàng</option>
              <option value="phone">Số điện thoại</option>
              <option value="url">Đường dẫn (URL)</option>
            </select>
            <select
              aria-label="Lọc theo trạng thái blacklist"
              value={threatStatusFilter}
              onChange={(event) => {
                setThreatStatusFilter(
                  event.target.value as "all" | "confirmed_blacklisted" | "suspected",
                );
                setThreatsPage(1);
              }}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="confirmed_blacklisted">Đã xác nhận</option>
              <option value="suspected">Đang xác minh</option>
            </select>
            <label className="search-box">
              <Search size={15} />
              <input
                value={threatQuery}
                onChange={(event) => {
                  setThreatQuery(event.target.value);
                  setThreatsPage(1);
                }}
                placeholder="Tìm STK, SĐT, URL hoặc kịch bản…"
              />
            </label>
            {(threatTypeFilter !== "all" ||
              threatStatusFilter !== "all" ||
              threatQuery) && (
              <button
                type="button"
                className="ops-clear-filter-btn"
                onClick={() => {
                  setThreatTypeFilter("all");
                  setThreatStatusFilter("all");
                  setThreatQuery("");
                  setThreatsPage(1);
                }}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
          <div className="ops-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ĐỐI TƯỢNG</th>
                  <th>LOẠI</th>
                  <th>BÁO CÁO / ĐỒNG THUẬN</th>
                  <th>KIỂU LỪA ĐẢO</th>
                  <th>TRẠNG THÁI</th>
                </tr>
              </thead>
              <tbody>
                {paginatedBlacklist.map((entry) => (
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
                      <td>
                        {entry.report_count} lượt ·{" "}
                        <small>
                          {entry.distinct_family_count ?? 0}/
                          {entry.consensus_threshold ?? 3} gia đình
                        </small>
                      </td>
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
            {filteredBlacklist.length === 0 && (
              <div className="ops-empty-state">
                {blacklist.length === 0
                  ? "Chưa có dữ liệu cảnh báo từ máy chủ."
                  : "Không có đối tượng nào khớp bộ lọc hiện tại."}
              </div>
            )}
          </div>
          <div className="queue-footer">
            <span>
              <span className="live-dot" />{" "}
              {filteredBlacklist.length > 0
                ? `Hiển thị ${threatsStartIndex + 1}–${Math.min(threatsStartIndex + THREATS_PAGE_SIZE, filteredBlacklist.length)} / ${filteredBlacklist.length} đối tượng`
                : "Không có đối tượng phù hợp"}
            </span>
            <div className="ops-queue-pagination">
              <button
                type="button"
                className="ops-page-btn"
                disabled={safeThreatsPage <= 1}
                onClick={() => setThreatsPage((p) => Math.max(1, p - 1))}
              >
                Trước
              </button>
              <span>
                Trang {safeThreatsPage}/{totalThreatsPages}
              </span>
              <button
                type="button"
                className="ops-page-btn"
                disabled={safeThreatsPage >= totalThreatsPages}
                onClick={() =>
                  setThreatsPage((p) => Math.min(totalThreatsPages, p + 1))
                }
              >
                Sau
              </button>
            </div>
          </div>
          <div className="ops-graph-section" style={{ marginTop: "1.15rem" }}>
            <FraudGraphCanvas
              graph={fraudGraph}
              loading={threatsExtraLoading}
              error={threatsExtraError}
              windowHours={graphWindowHours}
              focusNodeId={graphFocusNodeId}
              onWindowHoursChange={(hrs) => setGraphWindowHours(hrs)}
              onFocusNodeChange={(nodeId) => setGraphFocusNodeId(nodeId)}
              onRetry={reloadThreatsExtras}
            />
          </div>
          <div style={{ marginTop: "1rem" }}>
            <div className="ops-tool-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", marginBottom: "0.5rem" }}>
                <h3 style={{ margin: 0 }}>Khiếu nại Mở khóa (Merchant Appeals)</h3>
                <select
                  aria-label="Lọc trạng thái khiếu nại"
                  value={appealStatusFilter}
                  onChange={(event) => {
                    setAppealStatusFilter(
                      event.target.value as "all" | "pending" | "approved" | "rejected",
                    );
                    setAppealsPage(1);
                  }}
                  style={{ height: 32, padding: "0 8px", border: "1px solid var(--ops-line)", borderRadius: 7, fontSize: 12 }}
                >
                  <option value="all">Tất cả ({appeals.length})</option>
                  <option value="pending">Chờ duyệt</option>
                  <option value="approved">Đã mở khóa</option>
                  <option value="rejected">Từ chối</option>
                </select>
              </div>
              {threatsExtraError ? (
                <div className="ops-threats-error-box" role="alert">
                  <span>{threatsExtraError}</span>
                  <button
                    type="button"
                    disabled={threatsExtraLoading}
                    onClick={reloadThreatsExtras}
                  >
                    {threatsExtraLoading ? "Đang tải…" : "Thử tải lại"}
                  </button>
                </div>
              ) : filteredAppeals.length === 0 ? (
                <small>
                  {appeals.length === 0
                    ? "Chưa có hồ sơ khiếu nại từ hộ kinh doanh/shop nào."
                    : "Không có hồ sơ khiếu nại phù hợp."}
                </small>
              ) : (
                <>
                  <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.5rem" }}>
                    {paginatedAppeals.map((appeal) => {
                      const stMeta = appealStatusMeta(appeal.status);
                      return (
                      <li
                        key={appeal.appeal_id}
                        style={{
                          border: "1px solid rgba(0,0,0,0.08)",
                          borderRadius: "8px",
                          padding: "0.65rem",
                          fontSize: "0.84rem",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                          <b>
                            {appeal.merchant_name} ({appeal.entity_value})
                          </b>
                          <span className={`verdict-pill is-${stMeta.tone}`}>{stMeta.label}</span>
                        </div>
                        <div style={{ opacity: 0.85, marginTop: "0.25rem" }}>{appeal.reason}</div>
                        {appeal.tax_code && (
                          <small style={{ display: "block", opacity: 0.75, marginTop: "0.2rem" }}>
                            MST: {appeal.tax_code}
                          </small>
                        )}
                        {appeal.status === "pending" && (
                          <div style={{ display: "flex", gap: "0.45rem", marginTop: "0.45rem" }}>
                            <button
                              type="button"
                              disabled={appealBusyId === appeal.appeal_id}
                              onClick={() =>
                                void reviewMerchantAppeal(appeal.appeal_id, "approve")
                              }
                            >
                              Mở khóa (Approve)
                            </button>
                            <button
                              type="button"
                              disabled={appealBusyId === appeal.appeal_id}
                              onClick={() =>
                                void reviewMerchantAppeal(appeal.appeal_id, "reject")
                              }
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                      </li>
                      );
                    })}
                  </ul>
                  {totalAppealsPages > 1 && (
                    <div className="ops-queue-pagination" style={{ marginTop: "0.65rem" }}>
                      <button
                        type="button"
                        className="ops-page-btn"
                        disabled={safeAppealsPage <= 1}
                        onClick={() => setAppealsPage((p) => Math.max(1, p - 1))}
                      >
                        Trước
                      </button>
                      <span>
                        Trang {safeAppealsPage}/{totalAppealsPages}
                      </span>
                      <button
                        type="button"
                        className="ops-page-btn"
                        disabled={safeAppealsPage >= totalAppealsPages}
                        onClick={() =>
                          setAppealsPage((p) => Math.min(totalAppealsPages, p + 1))
                        }
                      >
                        Sau
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </section>
      )}
      {/* Danh sách báo cáo lừa đảo và trạng thái xử lý liên quan. */}
      {!isProfilePage && activePage === "scams" && (
        <section className="ops-card ops-page-table">
          <div className="ops-page-heading">
            <div>
              <h2>Báo cáo lừa đảo</h2>
            </div>
          </div>
          <div className="ops-threats-toolbar">
            <select
              aria-label="Lọc theo kết luận AI"
              value={scamVerdictFilter}
              onChange={(event) => {
                setScamVerdictFilter(
                  event.target.value as "all" | "HIGH_RISK_SCAM" | "SUSPICIOUS" | "SAFE",
                );
                setScamsPage(1);
              }}
            >
              <option value="all">Tất cả kết luận</option>
              <option value="HIGH_RISK_SCAM">Nguy cơ lừa đảo cao</option>
              <option value="SUSPICIOUS">Cần cảnh giác</option>
              <option value="SAFE">An toàn</option>
            </select>
            <label className="search-box">
              <Search size={15} />
              <input
                value={scamQuery}
                onChange={(event) => {
                  setScamQuery(event.target.value);
                  setScamsPage(1);
                }}
                placeholder="Tìm mã báo cáo, người gửi, nội dung…"
              />
            </label>
            {(scamVerdictFilter !== "all" || scamQuery) && (
              <button
                type="button"
                className="ops-clear-filter-btn"
                onClick={() => {
                  setScamVerdictFilter("all");
                  setScamQuery("");
                  setScamsPage(1);
                }}
              >
                Xóa bộ lọc
              </button>
            )}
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
                {paginatedScamReports.map((report) => {
                  const meta = verdictMeta(report.verdict);
                  return (
                    <tr key={report.report_id}>
                      <td>
                        <b>{report.report_id}</b>
                      </td>
                      <td>
                        {report.submitted_by_name}
                        {report.shared_to_family ? " · Chia sẻ gia đình" : ""}
                      </td>
                      <td>
                        <div style={{ display: "grid", gap: "0.25rem", justifyItems: "start" }}>
                          <span className={`verdict-pill is-${meta.tone}`}>
                            {meta.label}
                          </span>
                          <span>{report.summary}</span>
                        </div>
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
                  );
                })}
              </tbody>
            </table>
            {filteredScamReports.length === 0 && (
              <div className="ops-empty-state">
                {scamReports.length === 0
                  ? "Chưa có báo cáo lừa đảo nào được gửi."
                  : "Không có báo cáo lừa đảo nào khớp bộ lọc."}
              </div>
            )}
          </div>
          <div className="queue-footer">
            <span>
              <span className="live-dot" />{" "}
              {filteredScamReports.length > 0
                ? `Hiển thị ${scamsStartIndex + 1}–${Math.min(scamsStartIndex + SCAMS_PAGE_SIZE, filteredScamReports.length)} / ${filteredScamReports.length} báo cáo`
                : "Không có báo cáo phù hợp"}
            </span>
            <div className="ops-queue-pagination">
              <button
                type="button"
                className="ops-page-btn"
                disabled={safeScamsPage <= 1}
                onClick={() => setScamsPage((p) => Math.max(1, p - 1))}
              >
                Trước
              </button>
              <span>
                Trang {safeScamsPage}/{totalScamsPages}
              </span>
              <button
                type="button"
                className="ops-page-btn"
                disabled={safeScamsPage >= totalScamsPages}
                onClick={() =>
                  setScamsPage((p) => Math.min(totalScamsPages, p + 1))
                }
              >
                Sau
              </button>
            </div>
          </div>
        </section>
      )}
      {/* Trợ lý AI: danh sách Ngữ cảnh vụ việc bên trái, khung trò chuyện Messenger bên phải. */}
      {!isProfilePage && activePage === "copilot" && (
        <section className="ops-copilot-layout">
          <aside className="ops-card ops-copilot-context" aria-label="Danh sách ngữ cảnh vụ việc">
            <div className="ops-copilot-picker-head">
              <h3 style={{ margin: 0 }}>Ngữ cảnh vụ việc</h3>
              <span>
                {copilotMatchedIncidents.length > 0
                  ? `${copilotStartIndex + 1}–${Math.min(copilotStartIndex + COPILOT_PAGE_SIZE, copilotMatchedIncidents.length)}/${copilotMatchedIncidents.length}`
                  : "0 vụ việc"}
              </span>
            </div>
            <div className="ops-copilot-context-picker">
              <div className="filter-tabs" role="tablist" aria-label="Lọc trạng thái vụ việc">
                {(
                  [
                    ["all", "Tất cả"],
                    ["active", "Đang chờ"],
                    ["auto_resolved", "Đã xử lý"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={copilotFilter === id ? "selected" : ""}
                    onClick={() => {
                      setCopilotFilter(id);
                      setCopilotPage(1);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="ops-copilot-filters">
                <select
                  aria-label="Lọc theo mức rủi ro trợ lý"
                  value={copilotRiskFilter}
                  onChange={(event) => {
                    setCopilotRiskFilter(event.target.value);
                    setCopilotPage(1);
                  }}
                >
                  <option value="all">Tất cả mức rủi ro</option>
                  <option value="critical">Nghiêm trọng</option>
                  <option value="high">Cao</option>
                  <option value="medium">Trung bình</option>
                  <option value="low">Thấp</option>
                </select>
                <select
                  aria-label="Sắp xếp vụ việc trợ lý"
                  value={copilotSort}
                  onChange={(event) => {
                    setCopilotSort(event.target.value as IncidentSort);
                    setCopilotPage(1);
                  }}
                >
                  <option value="priority">Ưu tiên xử lý</option>
                  <option value="newest">Ngày mới nhất</option>
                  <option value="oldest">Ngày cũ nhất</option>
                  <option value="risk_desc">Điểm cao → thấp</option>
                </select>
              </div>
              <div className="ops-copilot-search-wrap">
                <Search size={14} />
                <input
                  id="copilot-tx-search"
                  value={copilotSearch}
                  onChange={(event) => {
                    setCopilotSearch(event.target.value);
                    setCopilotPage(1);
                  }}
                  placeholder="Tìm mã vụ, STK, khách hàng…"
                />
                {copilotSearch && (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa tìm vụ việc"
                    onClick={() => {
                      setCopilotSearch("");
                      setCopilotPage(1);
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <div
                className="ops-copilot-candidate-list"
                role="listbox"
                aria-label="Danh sách vụ việc khớp"
              >
                {paginatedCopilotIncidents.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={selected?.id === item.id}
                    className={`ops-copilot-candidate ${selected?.id === item.id ? "is-selected" : ""}`}
                    onClick={() => choose(item.id)}
                  >
                    <div>
                      <b>
                        {item.id} · {item.recipient}
                      </b>
                      <small>
                        {item.senderName ?? "Khách hàng"} · {fmt(item.amount)} · {statusText(item.status)}
                      </small>
                    </div>
                    <span
                      className={`ops-risk-badge ${item.score >= 85 ? "critical" : item.score >= 60 ? "high" : item.score >= 35 ? "medium" : "low"}`}
                    >
                      {item.score}đ
                    </span>
                  </button>
                ))}
                {paginatedCopilotIncidents.length === 0 && (
                  <div className="ops-copilot-candidate-empty">
                    Không tìm thấy vụ việc phù hợp.
                  </div>
                )}
              </div>
            </div>
            <div className="ops-copilot-context-footer">
              <div className="ops-queue-pagination">
                <button
                  type="button"
                  className="ops-page-btn"
                  disabled={safeCopilotPage <= 1}
                  onClick={() => setCopilotPage((p) => Math.max(1, p - 1))}
                >
                  Trước
                </button>
                <span>
                  Trang {safeCopilotPage}/{totalCopilotPages}
                </span>
                <button
                  type="button"
                  className="ops-page-btn"
                  disabled={safeCopilotPage >= totalCopilotPages}
                  onClick={() =>
                    setCopilotPage((p) => Math.min(totalCopilotPages, p + 1))
                  }
                >
                  Sau
                </button>
                {(copilotFilter !== "all" ||
                  copilotRiskFilter !== "all" ||
                  copilotSort !== "priority" ||
                  copilotSearch) && (
                  <button
                    type="button"
                    className="ops-clear-filter-btn"
                    onClick={() => {
                      setCopilotFilter("all");
                      setCopilotRiskFilter("all");
                      setCopilotSort("priority");
                      setCopilotSearch("");
                      setCopilotPage(1);
                    }}
                  >
                    Xóa lọc
                  </button>
                )}
              </div>
            </div>
          </aside>
          <div className="ops-card ops-copilot-chat">
            <div className="ops-chat-heading">
              <span className="ops-chat-avatar">
                <Sparkles size={18} />
              </span>
              <div>
                <h2>Trợ lý vận hành AI</h2>
                <span>
                  Đang hỗ trợ vụ việc {selected?.id ?? "chưa chọn"}
                </span>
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
            {selected && (
              <div className="ops-copilot-selected-bar">
                <div className="ops-copilot-selected-meta">
                  <b>{selected.recipient}</b>
                  <small>
                    {selected.id} · {selected.senderName ?? "Khách hàng"} · {fmt(selected.amount)}
                  </small>
                  <span
                    className={`ops-risk-badge ${selected.score >= 85 ? "critical" : selected.score >= 60 ? "high" : selected.score >= 35 ? "medium" : "low"}`}
                  >
                    Rủi ro {selected.score}/100
                  </span>
                  <small>
                    Gia đình:{" "}
                    {selected.decision === "flag_scam"
                      ? "Báo lừa đảo"
                      : selected.decision === "approve_safe"
                        ? "An toàn"
                        : selected.decision === "hold_verify"
                          ? "Xác minh thêm"
                          : "Đang chờ"}
                  </small>
                </div>
                <button
                  type="button"
                  className="ops-context-link"
                  onClick={() => navigateTo("queue")}
                >
                  Mở hồ sơ trong Hàng đợi <ChevronRight size={15} />
                </button>
              </div>
            )}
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
                      {allIncidents.length
                        ? "Chọn vụ việc cần phân tích"
                        : "Chưa có vụ việc cần xử lý"}
                    </b>
                    <span>
                      {allIncidents.length
                        ? "Chọn một hồ sơ ở danh sách Ngữ cảnh vụ việc bên trái để AI phân tích trên dữ liệu thực tế."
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
                    {allIncidents.length ? "Mở hàng đợi vụ việc" : "Mở hàng đợi"}
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
              {selected && currentChat.length === 0 && (
                <article className="ops-chat-message assistant">
                  <span className="ops-chat-message-avatar">
                    <Sparkles size={14} />
                  </span>
                  <div className="ops-chat-bubble">
                    <b>Trợ lý Waterpeach</b>
                    <p>
                      Tôi đã nạp ngữ cảnh vụ việc {selected.id} ({selected.recipient} ·{" "}
                      {fmt(selected.amount)}). Bạn có thể chọn câu hỏi gợi ý bên dưới hoặc
                      nhập câu hỏi về điểm rủi ro, dấu hiệu gian lận và bước xử lý.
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
            {selected && (
              <div className="ops-chat-prompts" aria-label="Câu hỏi gợi ý tiếp theo">
                {getDynamicCopilotPrompts(selected, currentChat).map((promptText) => (
                  <button
                    key={promptText}
                    type="button"
                    disabled={copilotLoading}
                    onClick={() => void sendCopilotQuestion(promptText)}
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            )}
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
                    : "Chọn vụ việc ở khung bên trái trước khi trò chuyện"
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
                {copilotLoading ? "..." : "GỬI"}
              </button>
            </form>
          </div>
        </section>
      )}
      {/* Báo cáo xử lý: phân tích hiệu quả bảo vệ tài sản, tồn đọng và action items. */}
      {!isProfilePage && activePage === "reports" && (() => {
        const totalVnd = allIncidents.reduce((sum, tx) => sum + tx.amount, 0);
        const blockedOrFlagged = allIncidents.filter(
          (tx) => tx.status === "blocked" || tx.decision === "flag_scam",
        );
        const protectedVnd = blockedOrFlagged.reduce((sum, tx) => sum + tx.amount, 0);
        const resolvedTxs = allIncidents.filter(
          (tx) =>
            tx.status === "blocked" ||
            tx.status === "released" ||
            tx.status === "completed",
        );
        const resolutionRate = allIncidents.length
          ? Math.round((resolvedTxs.length / allIncidents.length) * 100)
          : 0;
        const safeResolved = allIncidents.filter(
          (tx) => tx.decision === "approve_safe" || tx.status === "released",
        );
        const criticalBacklog = allIncidents.filter(
          (tx) => tx.status === "cooling_off" && tx.score >= 85,
        );
        const flaggedUnblocked = allIncidents.filter(
          (tx) => tx.decision === "flag_scam" && tx.status === "cooling_off",
        );
        const pendingGuardian = allIncidents.filter(
          (tx) => tx.status === "cooling_off" && tx.decision === "pending",
        );
        const highRiskBacklog = allIncidents.filter(
          (tx) => tx.status === "cooling_off" && tx.score >= 60,
        );
        const backlogVnd = highRiskBacklog.reduce((sum, tx) => sum + tx.amount, 0);
        const breakdownRows = [
          [
            "Đang tạm giữ chờ xử lý",
            allIncidents.filter((tx) => tx.status === "cooling_off"),
          ],
          [
            "Đã chặn gian lận",
            allIncidents.filter((tx) => tx.status === "blocked"),
          ],
          [
            "Đã mở khóa an toàn",
            allIncidents.filter((tx) => tx.status === "released"),
          ],
          [
            "Hoàn tất bình thường",
            allIncidents.filter((tx) => tx.status === "completed"),
          ],
        ] as const;

        return (
          <section className="ops-reports">
            <div className="ops-page-heading">
              <div>
                <h2>Báo cáo hiệu quả &amp; Tồn đọng xử lý</h2>
                <p className="ops-reports-subtitle">
                  Đánh giá giá trị tài sản được bảo vệ, tỷ lệ giảm báo nhầm và danh
                  sách việc cần xử lý ngay.
                </p>
              </div>
              <button
                type="button"
                onClick={exportFormattedExcelReport}
                className="ops-primary-action"
              >
                <Download size={16} /> Xuất báo cáo Excel (.xls)
              </button>
            </div>
            <div className="ops-kpi-grid reports-kpis">
              <article className="ops-kpi">
                <span className="ops-kpi-label">Tài sản đã bảo vệ</span>
                <b>{fmt(protectedVnd)}</b>
                <small>{blockedOrFlagged.length} giao dịch rủi ro được ngăn chặn</small>
              </article>
              <article className="ops-kpi">
                <span className="ops-kpi-label">Tỷ lệ xử lý dứt điểm</span>
                <b>{resolutionRate}%</b>
                <small>
                  {resolvedTxs.length}/{allIncidents.length} vụ việc đã đóng
                </small>
              </article>
              <article className="ops-kpi">
                <span className="ops-kpi-label">Xác minh an toàn (giảm FP)</span>
                <b>{safeResolved.length + (opsStats?.auto_resolved_count ?? 0)}</b>
                <small>
                  Giao dịch hợp lệ được gia đình/Ops mở khóa kịp thời
                </small>
              </article>
              <article className="ops-kpi">
                <span className="ops-kpi-label">Tồn đọng rủi ro cao</span>
                <b>{highRiskBacklog.length} vụ</b>
                <small>Giá trị chờ xác minh: {fmt(backlogVnd)}</small>
              </article>
            </div>
            <div className="ops-reports-grid">
              <section className="ops-card">
                <div className="ops-card-heading">
                  <div>
                    <h3>Hành động ưu tiên cần xử lý</h3>
                  </div>
                  <span>Workable Action Items</span>
                </div>
                <div className="ops-action-items">
                  {flaggedUnblocked.length > 0 && (
                    <div className="ops-action-item">
                      <div className="ops-action-item-body">
                        <span className="ops-action-priority critical">KHẨN CẤP</span>
                        <b>
                          {flaggedUnblocked.length} giao dịch gia đình đã báo lừa đảo nhưng chưa chốt chặn
                        </b>
                        <p>
                          Tổng giá trị {fmt(flaggedUnblocked.reduce((s, t) => s + t.amount, 0))}.
                          Cần xác nhận chặn vĩnh viễn và đưa STK vào Threat Blacklist.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ops-action-item-btn"
                        onClick={() => {
                          setFilter("active");
                          setRiskFilter("all");
                          choose(flaggedUnblocked[0].id);
                          navigateTo("queue");
                        }}
                      >
                        Xem &amp; chặn ngay <ChevronRight size={15} />
                      </button>
                    </div>
                  )}
                  {criticalBacklog.length > 0 && (
                    <div className="ops-action-item">
                      <div className="ops-action-item-body">
                        <span className="ops-action-priority high">ƯU TIÊN CAO</span>
                        <b>
                          {criticalBacklog.length} vụ việc điểm rủi ro ≥ 85 đang trong thời gian hạ nhiệt
                        </b>
                        <p>
                          Tổng giá trị {fmt(criticalBacklog.reduce((s, t) => s + t.amount, 0))}.
                          Cần rà soát kịch bản gọi trấn an khách hàng hoặc liên hệ người giám hộ.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ops-action-item-btn"
                        onClick={() => {
                          setFilter("active");
                          setRiskFilter("critical");
                          choose(criticalBacklog[0].id);
                          navigateTo("queue");
                        }}
                      >
                        Mở hàng đợi nghiêm trọng <ChevronRight size={15} />
                      </button>
                    </div>
                  )}
                  {pendingGuardian.length > 0 && (
                    <div className="ops-action-item">
                      <div className="ops-action-item-body">
                        <span className="ops-action-priority info">THEO DÕI</span>
                        <b>
                          {pendingGuardian.length} vụ việc chưa có phản hồi từ người thân
                        </b>
                        <p>
                          Có thể dùng Trợ lý vận hành AI để đánh giá trước bằng chứng và chuẩn bị kịch bản gọi khách hàng.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ops-action-item-btn"
                        onClick={() => openCopilotForTx(pendingGuardian[0].id)}
                      >
                        Rà soát với AI <ChevronRight size={15} />
                      </button>
                    </div>
                  )}
                  {flaggedUnblocked.length === 0 &&
                    criticalBacklog.length === 0 &&
                    pendingGuardian.length === 0 && (
                      <div className="ops-empty-state">
                        Tuyệt vời — Không còn vụ việc tồn đọng nào cần xử lý gấp.
                      </div>
                    )}
                </div>
              </section>
              <section className="ops-card">
                <div className="ops-card-heading">
                  <div>
                    <h3>Phân tích theo trạng thái &amp; giá trị</h3>
                  </div>
                  <span>Tổng {fmt(totalVnd)}</span>
                </div>
                <div className="ops-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>TRẠNG THÁI</th>
                        <th>SỐ VỤ</th>
                        <th>GIÁ TRỊ</th>
                        <th>TỶ LỆ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {breakdownRows.map(([label, list]) => {
                        const sumVnd = list.reduce((s, tx) => s + tx.amount, 0);
                        const pct = allIncidents.length
                          ? Math.round((list.length / allIncidents.length) * 100)
                          : 0;
                        return (
                          <tr key={label}>
                            <td>
                              <b>{label}</b>
                            </td>
                            <td>{list.length}</td>
                            <td>{fmt(sumVnd)}</td>
                            <td>{pct}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </section>
        );
      })()}
      {/* Hàng đợi: bộ lọc, danh sách vụ việc và hồ sơ chi tiết đang chọn. */}
      {!isProfilePage && activePage === "queue" && (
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
              <div className="queue-sticky-header">
                <div className="queue-head">
                  <div>
                    <h2>Hàng đợi ưu tiên</h2>
                  </div>
                  <span className="queue-count">{sortedFiltered.length} VỤ VIỆC</span>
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
                        onClick={() => {
                          setFilter(id);
                          setQueuePage(1);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Lọc theo mức rủi ro"
                    value={riskFilter}
                    onChange={(event) => {
                      setRiskFilter(event.target.value);
                      setQueuePage(1);
                    }}
                  >
                    <option value="all">Tất cả mức rủi ro</option>
                    <option value="critical">Nghiêm trọng</option>
                    <option value="high">Cao</option>
                    <option value="medium">Trung bình</option>
                    <option value="low">Thấp</option>
                  </select>
                  <select
                    aria-label="Sắp xếp vụ việc"
                    value={queueSort}
                    onChange={(event) => {
                      setQueueSort(event.target.value as IncidentSort);
                      setQueuePage(1);
                    }}
                  >
                    <option value="priority">Ưu tiên xử lý</option>
                    <option value="newest">Ngày mới nhất</option>
                    <option value="oldest">Ngày cũ nhất</option>
                    <option value="risk_desc">Điểm rủi ro cao → thấp</option>
                  </select>
                  <label className="search-box">
                    <Search size={15} />
                    <input
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setQueuePage(1);
                      }}
                      placeholder="Tìm vụ việc…"
                    />
                  </label>
                </div>
              </div>
              <div className="incident-list">
                {paginatedIncidents.map((tx, idx) => {
                  const dateLabel = tx.createdDate ?? tx.created.split(" · ")[0] ?? "";
                  const prevDate =
                    idx > 0
                      ? paginatedIncidents[idx - 1].createdDate ??
                        paginatedIncidents[idx - 1].created.split(" · ")[0] ??
                        ""
                      : "";
                  const showDateHeader =
                    (queueSort === "newest" || queueSort === "oldest") &&
                    Boolean(dateLabel) &&
                    dateLabel !== prevDate;
                  return (
                    <div key={tx.id}>
                      {showDateHeader && (
                        <div className="queue-date-divider">
                          <span>Ngày {dateLabel}</span>
                        </div>
                      )}
                      <button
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
                    </div>
                  );
                })}
                {sortedFiltered.length === 0 && (
                  <div className="queue-empty">
                    Không tìm thấy vụ việc phù hợp.
                  </div>
                )}
              </div>
              <div className="queue-footer">
                <span>
                  <span className="live-dot" />{" "}
                  {sortedFiltered.length > 0
                    ? `Hiển thị ${queueStartIndex + 1}–${Math.min(queueStartIndex + QUEUE_PAGE_SIZE, sortedFiltered.length)} / ${sortedFiltered.length} vụ việc`
                    : "Không có vụ việc phù hợp"}
                </span>
                <div className="ops-queue-pagination">
                  <button
                    type="button"
                    className="ops-page-btn"
                    disabled={safeQueuePage <= 1}
                    onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                  >
                    Trước
                  </button>
                  <span>
                    Trang {safeQueuePage}/{totalQueuePages}
                  </span>
                  <button
                    type="button"
                    className="ops-page-btn"
                    disabled={safeQueuePage >= totalQueuePages}
                    onClick={() =>
                      setQueuePage((p) => Math.min(totalQueuePages, p + 1))
                    }
                  >
                    Sau
                  </button>
                  {(query || filter !== "all" || riskFilter !== "all" || queueSort !== "priority") && (
                    <button
                      type="button"
                      className="ops-clear-filter-btn"
                      onClick={() => {
                        setQuery("");
                        setFilter("all");
                        setRiskFilter("all");
                        setQueueSort("priority");
                        setQueuePage(1);
                      }}
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </div>
              </div>
            </section>
            {/* Hồ sơ chi tiết: tiêu đề & tab cố định, nội dung cuộn mượt bên dưới. */}
            <section className="case-panel" id="ops-case">
              {selected ? (
                <>
                  <div className="case-sticky-header">
                    <div className="case-title">
                      <div>
                        <span className="case-label">
                          <Sparkles size={13} /> TÓM TẮT VỤ VIỆC BẰNG AI
                        </span>
                        <h2>{selected?.recipient ?? "Chưa chọn vụ việc"}</h2>
                        <p>
                          {selected?.id} · {selected?.created} · {selected?.senderName}, {ageGroupLabel(selected?.ageGroup)}
                        </p>
                      </div>
                      <div className="case-title-actions">
                        <button
                          type="button"
                          className="ops-jump-copilot-btn"
                          onClick={() => openCopilotForTx(selected.id)}
                        >
                          <Sparkles size={14} /> Hỏi Trợ lý AI
                        </button>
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
                  </div>
                  <div className="case-scroll-body">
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
                          selected.created,
                          "Hệ thống phát hiện giao dịch rủi ro",
                          `AI chấm điểm ${selected.score}/100 · ${selected.score >= 85 ? "RỦI RO NGHIÊM TRỌNG" : selected.score >= 60 ? "RỦI RO CAO" : "CẦN THEO DÕI"}`,
                        ],
                        [
                          selected.created,
                          "Trạng thái xử lý giao dịch",
                          `Hiện tại: ${statusText(selected.status)}`,
                        ],
                        [
                          selected.created,
                          "Phản hồi từ gia đình",
                          selected.decision === "flag_scam"
                            ? "Người thân đã báo lừa đảo"
                            : selected.decision === "approve_safe"
                              ? "Người thân đã xác nhận an toàn"
                              : selected.decision === "hold_verify"
                                ? "Người thân yêu cầu tạm giữ thêm 30 phút"
                                : "Đang chờ xác minh từ gia đình",
                        ],
                        [
                          selected.opsDecision && selected.opsDecision !== "pending" ? selected.created : "—",
                          "Fraud Ops tiếp nhận vụ việc",
                          selected.opsDecision === "confirmed_fraud"
                            ? "Đã xác nhận gian lận & xử lý"
                            : selected.opsDecision === "false_positive"
                              ? "Đã mở khóa an toàn"
                              : "Chờ nhân viên xử lý",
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
      {/* Trang hồ sơ nhân viên Fraud Ops. */}
      {isProfilePage && (
        <section className="ops-card ops-profile-page" aria-label="Hồ sơ Fraud Ops">
          <Link className="ops-profile-back" href="/fraud-ops">
            <ArrowLeft size={17} /> Quay lại tổng quan
          </Link>
          <div className="ops-card-heading">
            <div>
              <span className="eyebrow">TÀI KHOẢN NỘI BỘ</span>
              <h2>Hồ sơ Fraud Ops</h2>
              <p>{currentUserName} · Nhân viên vận hành</p>
            </div>
          </div>
          <OpsProfileSettings
            activeSection={profileSection}
            onLogout={logout}
            onSelect={(title) =>
              setProfileSection((curr) => (curr === title ? "" : title))
            }
          />
          {profileSection === "Hồ sơ của tôi" && (
            <div className="profile-detail-card">
              <h4>Thông tin tài khoản vận hành</h4>
              <ul className="profile-detail-list">
                <li>
                  <span>Họ tên</span>
                  <b>{currentUserName}</b>
                </li>
                <li>
                  <span>Vai trò</span>
                  <b>Nhân viên Fraud Ops</b>
                </li>
                <li>
                  <span>Kết nối máy chủ</span>
                  <b>{apiConnected ? "Đang hoạt động" : "Ngoại tuyến"}</b>
                </li>
                <li>
                  <span>Hồ sơ đang theo dõi</span>
                  <b>{allIncidents.length} vụ việc</b>
                </li>
              </ul>
            </div>
          )}
          {profileSection === "Bảo mật" && (
            <div className="profile-detail-card">
              <h4>Quyền riêng tư &amp; bảo vệ phiên</h4>
              <ul className="profile-policy-list">
                <li>Phiên làm việc được xác thực bằng JWT riêng cho vai trò Fraud Ops.</li>
                <li>Mọi thao tác chặn / mở khóa giao dịch đều ghi nhận audit trail theo mã nhân viên.</li>
                <li>Không chia sẻ thông tin đăng nhập hoặc ảnh chụp màn hình dữ liệu khách hàng.</li>
              </ul>
            </div>
          )}
          {profileSection === "Chính sách" && (
            <div className="profile-detail-card">
              <h4>Chính sách xử lý dữ liệu</h4>
              <ul className="profile-policy-list">
                <li>Dữ liệu vụ việc chỉ được dùng để điều tra và bảo vệ tài sản khách hàng.</li>
                <li>Hệ thống áp dụng nguyên tắc Privacy-First với gia đình người dùng.</li>
                <li>Tuân thủ quy trình lưu giữ bằng chứng phục vụ tra soát ngân hàng.</li>
              </ul>
            </div>
          )}
        </section>
      )}
      <LogoutConfirmDialog
        open={logoutConfirmOpen}
        roleName="Fraud Ops"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          logout();
          window.location.replace("/login");
        }}
      />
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
                      const refreshed = await request<BlacklistListResponse>("/ops/blacklist", {
                        authRole: "fraud_ops",
                      });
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
          Hồ sơ của tôi<small>Thông tin cá nhân và tài khoản</small>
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
          Bảo mật<small>Quyền riêng tư và bảo vệ phiên làm việc</small>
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
      <button type="button" onClick={onLogout}>
        <LogOut />
        <span>Đăng xuất</span>
        <ChevronRight />
      </button>
    </div>
  );
}
