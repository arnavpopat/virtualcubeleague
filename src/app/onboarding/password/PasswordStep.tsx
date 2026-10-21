"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SetPasswordForm } from "@/components/SetPasswordForm";
import { btn } from "@/components/ui";

export function PasswordStep({ next }: { next: string }) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-4">
      <SetPasswordForm submitLabel="Set password" onSaved={() => { router.replace(next); router.refresh(); }} />
      <Link href={next} className={btn("ghost", "sm", "self-start")} data-testid="skip-password">Skip for now</Link>
    </div>
  );
}
