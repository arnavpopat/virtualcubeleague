import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SignOutIcon } from "./icons";
import { StatsLink } from "./StatsLink";
import { btn } from "./ui";

export async function UserMenu() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) {
    return <Link href="/login" className={btn("primary", "sm", "ml-auto")} data-testid="sign-in">Sign in</Link>;
  }
  const { data: profile } = await supabase.from("profiles").select("username, is_admin").eq("id", user.id).single();
  return (
    <div className="ml-auto flex min-w-0 items-center gap-0.5 sm:gap-1">
      {profile?.is_admin && <Link href="/admin" className={btn("ghost", "sm")}>Admin</Link>}
      <StatsLink />
      {profile?.username ? (
        <Link href={`/u/${profile.username}`} className={btn("ghost", "sm", "min-w-0 font-mono text-fg")} data-testid="me">
          <span className="max-w-[7rem] truncate sm:max-w-none">{profile.username}</span>
        </Link>
      ) : (
        <Link href="/onboarding" className={btn("ghost", "sm")}>Choose a username</Link>
      )}
      <form action="/auth/signout" method="post">
        <button type="submit" className={btn("ghost", "sm", "px-2 sm:px-3")} aria-label="Sign out">
          <SignOutIcon size={16} className="sm:hidden" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </form>
    </div>
  );
}
