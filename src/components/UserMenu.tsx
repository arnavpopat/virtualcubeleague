import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { btn } from "./ui";

export async function UserMenu() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) {
    return <Link href="/login" className={btn("primary", "sm", "ml-auto")} data-testid="sign-in">Sign in</Link>;
  }
  const { data: profile } = await supabase.from("profiles").select("username, is_admin").eq("id", user.id).single();
  return (
    <div className="ml-auto flex min-w-0 items-center gap-1">
      {profile?.is_admin && <Link href="/admin" className={btn("ghost", "sm")}>Admin</Link>}
      {profile?.username ? (
        <Link href={`/u/${profile.username}`} className={btn("ghost", "sm", "min-w-0 font-mono text-fg")} data-testid="me">
          <span className="max-w-[8rem] truncate sm:max-w-none">{profile.username}</span>
        </Link>
      ) : (
        <Link href="/onboarding" className={btn("ghost", "sm")}>Choose a username</Link>
      )}
      <form action="/auth/signout" method="post">
        <button type="submit" className={btn("ghost", "sm")}>Sign out</button>
      </form>
    </div>
  );
}
