import { HeartHandshake } from "lucide-react";
import { RoleLoginForm } from "../role-login-form";

export default function GuardianLoginPage() {
  return <RoleLoginForm role="guardian" title="Người giám hộ" Icon={HeartHandshake} />;
}
