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
