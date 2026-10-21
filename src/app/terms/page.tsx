import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Service · VirtualCubeLeague" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <p>
        These terms apply to your use of VirtualCubeLeague at <Link href="/">virtualcubeleague.com</Link> (&quot;the
        service&quot;). By creating an account or playing, you agree to them. Questions:{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>

      <h2>Who can use it</h2>
      <p>
        You must be at least 13 years old. If you&apos;re under the age of majority where you live, you need a parent or
        guardian&apos;s permission.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>Keep your sign-in details private. You&apos;re responsible for what happens on your account.</li>
        <li>One account per person for ranked play.</li>
        <li>Usernames must not impersonate others, or be offensive, hateful, or sexual. We may change or remove usernames that break this rule.</li>
      </ul>

      <h2>Fair play</h2>
      <p>Ranked results and leaderboards only mean something if everyone solves for real. You agree not to:</p>
      <ul>
        <li>use macros, scripts, bots, computer solvers, or any automation to make moves;</li>
        <li>tamper with the site, its timing, or the data it sends to our servers;</li>
        <li>use more than one account to manipulate matchmaking or ratings, or arrange results with another player;</li>
        <li>look up a solution to a scramble during a solve.</li>
      </ul>
      <p>
        We check solves automatically and review suspicious ones. We may remove results, reset ratings, or suspend or ban
        accounts that break these rules.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Don&apos;t harass other players, attempt to break or overload the service, access accounts or data that aren&apos;t
        yours, or use the service for anything illegal.
      </p>

      <h2>Our content</h2>
      <p>
        The site, its software, and its design belong to VirtualCubeLeague. You may use the service for personal,
        non-commercial play. VirtualCubeLeague is not affiliated with or endorsed by any puzzle manufacturer.
      </p>

      <h2>Your data</h2>
      <p>
        Your username, ratings, results, and replays of finished matches are shown to other players as described in our{" "}
        <Link href="/privacy">Privacy Policy</Link>, which also explains how we handle your data.
      </p>

      <h2>Availability and changes</h2>
      <p>
        We&apos;re a small project and may change, pause, or end features (including ratings and leaderboards) at any time.
        We may update these terms; if we make significant changes, we&apos;ll update the date above and tell signed-in
        players on the site. Continuing to use the service means you accept the updated terms.
      </p>

      <h2>Ending your account</h2>
      <p>
        You can stop using the service at any time and ask us to delete your account by emailing{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We may suspend or close accounts that break these terms.
      </p>

      <h2>No warranty</h2>
      <p>
        The service is provided &quot;as is&quot; and &quot;as available&quot;, without warranties of any kind. We don&apos;t
        guarantee it will be uninterrupted, error-free, or that data (including ratings and results) will never be lost.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the extent the law allows, VirtualCubeLeague isn&apos;t liable for indirect or consequential losses, or for any
        loss of data, ratings, or results, arising from your use of the service. Nothing in these terms limits rights you
        have under laws that can&apos;t be waived.
      </p>

      <h2>Contact</h2>
      <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
    </LegalPage>
  );
}
