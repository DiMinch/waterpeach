"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Workspace } from "@/app/(workspace)/workspace";

function GuardianProfileContent() {
  const searchParams = useSearchParams();
  return (
    <Workspace
      role="guardian"
      guardianPage="profile"
      guardianProfileSection={searchParams.get("section") ?? ""}
    />
  );
}

export default function GuardianProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="profile-route-fallback" role="status">
          Đang mở hồ sơ…
        </div>
      }
    >
      <GuardianProfileContent />
    </Suspense>
  );
}
