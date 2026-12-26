import type { Metadata } from "next";
import { Suspense } from "react";
import { adminConfigured, isSignedIn } from "@/lib/server/admin-session";
import { LoginForm } from "./LoginForm";
import { NotifyBoard } from "./NotifyBoard";

export const metadata: Metadata = {
  title: "Owner · CrewJio",
  robots: { index: false, follow: false },
};

// Whether you see the form or the board depends on your cookie, so it is read per request,
// inside Suspense (the page shell itself is static).
async function Gate() {
  if (!(await isSignedIn())) return <LoginForm configured={adminConfigured()} />;
  return <NotifyBoard />;
}

export default function NotifyPage() {
  return (
    <Suspense fallback={<main className="min-h-[100dvh]" aria-busy="true" />}>
      <Gate />
    </Suspense>
  );
}
