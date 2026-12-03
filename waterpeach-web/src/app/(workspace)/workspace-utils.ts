import type { Tx } from "./workspace-types";

export const fmt = (n: number): string =>
  `${new Intl.NumberFormat("vi-VN").format(n)} ₫`;

export const riskLabel = (value: string): string => {
  const labels: Record<string, string> = {
    FAKE_AUTHORITY_OR_URGENCY: "Giả danh cơ quan, thúc giục chuyển tiền",
    SUSPICIOUS_TRANSFER: "Giao dịch đáng ngờ",
    IMPERSONATION: "Mạo danh",
    PHISHING: "Lừa lấy thông tin",
    UNCLASSIFIED: "Chưa phân loại",
  };
  return labels[value] ?? "Dấu hiệu cần lưu ý";
};

export const tacticLabel = (value: string): string => {
  const labels: Record<string, string> = {
    AUTHORITY: "Mạo danh cơ quan",
    URGENCY: "Thúc giục xử lý gấp",
    FEAR: "Đe dọa, gây sợ hãi",
    GREED: "Hứa hẹn lợi ích",
    RECIPROCITY_COMMITMENT: "Tạo cảm giác mắc nợ",
  };
  return labels[value] ?? "Thủ đoạn đáng ngờ";
};

export const statusText = (status: Tx["status"]): string =>
  status === "cooling_off"
    ? "Đang chờ xác minh"
    : status === "blocked"
      ? "Đã chặn"
      : status === "released"
        ? "Đã mở khóa"
        : "Hoàn tất";

export type PillTone = "danger" | "warn" | "safe";

export const verdictMeta = (
  verdict: string,
): { label: string; tone: PillTone } => {
  switch (verdict) {
    case "HIGH_RISK_SCAM":
      return { label: "Nguy cơ lừa đảo cao", tone: "danger" };
    case "SUSPICIOUS":
      return { label: "Cần cảnh giác", tone: "warn" };
    case "SAFE":
      return { label: "An toàn", tone: "safe" };
    default:
      return { label: "Cần xem xét", tone: "warn" };
  }
};

export const entityTypeLabel = (entityType: string): string => {
  switch (entityType) {
    case "CORPORATION":
      return "Doanh nghiệp";
    case "MERCHANT_HKD":
      return "Hộ kinh doanh";
    case "INDIVIDUAL":
      return "Cá nhân";
    default:
      return "Chưa xác định";
  }
};

export const appealStatusMeta = (
  status: string,
): { label: string; tone: PillTone } => {
  switch (status) {
    case "approved":
      return { label: "Đã mở khóa", tone: "safe" };
    case "rejected":
      return { label: "Từ chối", tone: "danger" };
    default:
      return { label: "Chờ duyệt", tone: "warn" };
  }
};

export const ringPatternLabel = (pattern: string): string => {
  switch (pattern) {
    case "FAN_IN_MULE":
      return "Tài khoản nhận rải rác (Fan-in)";
    case "FAN_OUT_BURST":
      return "Chuyển tẩu tán nhanh (Fan-out)";
    case "SHARED_DEVICE":
      return "Dùng chung thiết bị";
    case "SHARED_IP":
      return "Dùng chung IP";
    default:
      return pattern;
  }
};
