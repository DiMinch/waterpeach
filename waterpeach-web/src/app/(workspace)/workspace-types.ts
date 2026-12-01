import type { OpsDecision } from "@/types/api";

export type Role = "victim" | "guardian" | "fraud_ops";
export type GuardianPage = "alerts" | "feed" | "family" | "profile";
export type Decision = "flag_scam" | "approve_safe" | "hold_verify";
export type TxStatus = "cooling_off" | "blocked" | "released" | "completed";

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
  opsDecision?: OpsDecision;
  coolingOffExpiresAt?: string | null;
  verificationQuestions?: string[];
  created: string;
  createdAt?: string;
  createdDate?: string;
  reason: string;
  victimName?: string;
  relationship?: string;
  senderName?: string;
  ageGroup?: string;
};

export type ScamResult = {
  report_id: string;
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
  shared_to_family: boolean;
  blacklisted_entities_count: number;
  used_fallback: boolean;
  forensic_analysis: import("@/types/api").ForensicAnalysis | null;
  created_at: string;
};

export type Persisted = {
  transactions: Tx[];
  balance: number;
  guardians: string[];
  blacklist: string[];
  feed: string[];
};
