"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Workspace } from "@/app/(workspace)/workspace";

function VictimProfileContent() {
  const searchParams = useSearchParams();
  return (
    <Workspace
      role="victim"
      victimProfilePage
      victimProfileSection={searchParams.get("section") ?? ""}
    />
  );
}

export default function VictimProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="profile-route-fallback" role="status">
          Đang mở hồ sơ…
        </div>
      }
    >
      <VictimProfileContent />
    </Suspense>
  );
}
