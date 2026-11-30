import { Fingerprint } from "lucide-react";
import { RoleLoginForm } from "../role-login-form";

export default function FraudOpsLoginPage() {
  return <RoleLoginForm role="fraud_ops" title="Nhân viên giám sát" Icon={Fingerprint} />;
}
