import type { Metadata } from "next";
import { NotifyForm } from "./NotifyForm";

export const metadata: Metadata = {
  title: "Notifications · CrewJio",
  robots: { index: false, follow: false },
};

export default function NotifyPage() {
  return (
    <main className="mx-auto min-h-[100dvh] max-w-[40rem] px-4 py-12">
      <NotifyForm />
    </main>
  );
}
