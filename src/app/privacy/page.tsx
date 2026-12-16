import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy · VirtualCubeLeague" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        VirtualCubeLeague (&quot;we&quot;, &quot;us&quot;) is a website for solving a virtual 3x3 cube and racing other
        players, at <Link href="/">virtualcubeleague.com</Link>. This policy explains what we collect, why, and the choices
        you have. Questions: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your email address, a password (stored only as a secure hash by our auth provider), and the username you choose.</li>
        <li><strong>If you sign in with Google:</strong> we receive your name, email address, and profile picture from Google. We use only the email address, to identify your account. We don&apos;t access anything else in your Google account.</li>
        <li><strong>Gameplay:</strong> your solves (the scramble, every move with its timestamp, solve time, move count), match results, rating history, and live-room participation.</li>
        <li><strong>Trainer:</strong> your practice attempts (case, time, moves), which cases you&apos;re learning, and any algorithms you save.</li>
        <li><strong>Settings:</strong> your key bindings, cube colors, and animation speed.</li>
        <li><strong>Age:</strong> that you confirmed you&apos;re 13 or older when you created your account.</li>
        <li>
          <strong>Premium (only if you subscribe):</strong> payments are handled by Stripe. We receive and keep your Stripe
          customer and subscription IDs, the subscription&apos;s status, and when the paid period ends. We never receive or
          store your card number.
        </li>
        <li><strong>Technical data:</strong> our hosting and database providers record standard request logs (such as IP address, browser type, and time of request) for security and to keep the service running.</li>
        <li><strong>Guest play:</strong> playing without an account (a live room, the Daily Scramble, a challenge link) creates an anonymous account with no email or name.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run your account, sign you in, and send account emails (confirming your address, resetting your password).</li>
        <li>To run the game: matchmaking, ratings, leaderboards, replays, and your solve history.</li>
        <li>To keep play fair: we analyze move logs and timing to detect cheating, such as macros or computer solvers.</li>
        <li>To break your solves down into stages (cross, F2L pairs, OLL, PLL), with their times and the cases you got, for your own stats. The detailed breakdown is part of Premium.</li>
        <li>If you subscribe to Premium: to process the subscription and switch Premium on and off.</li>
        <li>To secure and debug the service.</li>
        <li>If you turn on &quot;Notify me&quot; for the Weekly Comp, we&apos;ll send you one email when it launches.</li>
      </ul>
      <p>We don&apos;t sell your data, show ads, or use your data for advertising.</p>

      <h2>What other players can see</h2>
      <ul>
        <li>Your username, rating, win/loss record, best times, rating history, and leaderboard positions are public.</li>
        <li>While you have Premium, a Supporter badge shows next to your username on your profile, the leaderboards and match results.</li>
        <li>After a ranked match or live round ends, your opponent can see your time and watch a replay of your solve.</li>
        <li>Your email address, your solo practice history, and anti-cheat data are never shown to other players.</li>
        <li>If you share a match result, its public page shows your username, time, result and rating change. Your opponent appears only by their rating, never their name or time.</li>
        <li>
          Daily Scramble and Daily Comp results are public: the day&apos;s leaderboard shows your username (or
          &quot;Guest&quot; and a number if you play without an account), your rank, average and best time. Your
          individual times and replays become visible to players who have finished that day&apos;s attempts, and to
          everyone once the day is over.
        </li>
        <li>
          If you create a challenge link, anyone with the link sees your username and your time on that scramble. Taking
          someone&apos;s challenge puts your username (or &quot;Guest&quot; and a number) and your time on that
          challenge&apos;s results, which anyone with the link can see; the creator and other finishers can also watch
          your replay.
        </li>
        <li>
          When nobody near a player&apos;s rating is online, a recent ranked solve of yours may be used as a
          &quot;ghost&quot;: after they solve the same scramble, they see your username, your rating at the time, your
          time and a replay of your solve.
        </li>
      </ul>

      <h2>Cookies and local storage</h2>
      <p>
        We use cookies only to keep you signed in. Your browser&apos;s local storage holds your settings and solo practice
        session. We don&apos;t use advertising or tracking cookies.
      </p>
      <p>
        We count page views with Vercel Web Analytics, which uses no cookies and doesn&apos;t identify you: it records the
        page, referrer, browser, device type and country, and tells visits apart with an anonymous hash that resets
        every day.
      </p>

      <h2>Services we rely on</h2>
      <p>These providers process data on our behalf, only to run the service:</p>
      <ul>
        <li><strong>Supabase</strong>: database and authentication (data stored in the United States).</li>
        <li><strong>Vercel</strong>: website hosting and cookieless page-view analytics.</li>
        <li><strong>Resend</strong>: sending account emails.</li>
        <li><strong>Google</strong>: only if you choose &quot;Continue with Google&quot;.</li>
        <li><strong>Stripe</strong>: payments and subscriptions, only if you subscribe to Premium. Stripe handles your card details under its own privacy policy.</li>
      </ul>

      <h2>Google user data</h2>
      <p>
        VirtualCubeLeague&apos;s use of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. We use Google sign-in only to identify your account.
      </p>

      <h2>How long we keep data</h2>
      <p>
        We keep your account and gameplay data while your account exists. If you delete your account, we first cancel any
        Premium subscription, then delete your email, password, settings, solo history, trainer data and Daily and
        challenge results. Results of ranked matches you played may be kept in anonymized form so your opponents&apos;
        histories and ratings stay correct. Stripe keeps records of past payments as the law requires.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>You can change your settings and password at any time in Settings, and delete your account there too.</li>
        <li>You can cancel Premium at any time from the Premium page (Manage subscription).</li>
        <li>To get a copy of your data, correct it, or delete your account, email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We&apos;ll respond within 30 days.</li>
      </ul>

      <h2>Children</h2>
      <p>
        Accounts are for players 13 and older, and we ask you to confirm your age when you create one. Younger players can
        still play Solo, the trainer and the Daily Scramble as a guest, which stores no email or name. We don&apos;t
        knowingly collect personal data from children under 13. If you believe a child under 13 has an account, email us
        and we&apos;ll delete it.
      </p>

      <h2>Security</h2>
      <p>
        We use encrypted connections (HTTPS), hashed passwords, and access controls on all data. No service is perfectly
        secure, but we work to protect yours.
      </p>

      <h2>Changes</h2>
      <p>
        If we change this policy, we&apos;ll update the date above, and tell signed-in players about significant changes on
        the site.
      </p>

      <p>See also our <Link href="/terms">Terms of Service</Link>.</p>
    </LegalPage>
  );
}
