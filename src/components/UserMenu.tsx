import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export async function UserMenu() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) {
    return <Link href="/login" className="ml-auto" data-testid="sign-in">Sign in</Link>;
  }
  const { data: profile } = await supabase.from("profiles").select("username, is_admin").eq("id", user.id).single();
  return (
    <div className="ml-auto flex items-center gap-4">
      {profile?.is_admin && <Link href="/admin" className="text-neutral-500">Admin</Link>}
      {profile?.username ? (
        <Link href={`/u/${profile.username}`} className="font-mono" data-testid="me">{profile.username}</Link>
      ) : (
        <Link href="/onboarding" className="underline">Choose a username</Link>
      )}
      <form action="/auth/signout" method="post">
        <button type="submit" className="text-neutral-500">Sign out</button>
      </form>
    </div>
  );
}
