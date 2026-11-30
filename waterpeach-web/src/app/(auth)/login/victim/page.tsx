import { Wallet } from "lucide-react";
import { RoleLoginForm } from "../role-login-form";

export default function VictimLoginPage() {
  return <RoleLoginForm role="victim" title="Người được bảo vệ" Icon={Wallet} />;
}
