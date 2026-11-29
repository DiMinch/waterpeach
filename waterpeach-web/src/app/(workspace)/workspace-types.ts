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
  created: string;
  reason: string;
};

export type ScamResult = {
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
