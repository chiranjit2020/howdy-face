import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail, ReviewNote, Section } from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy · HowdyFace",
  description: "What HowdyFace and its providers see during a call, how long anything is kept, and your rights.",
};

/** Every figure here mirrors DATA_RETENTION.md; change both together. */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      current="/privacy"
      intro={
        <>
          <p>
            HowdyFace is built to keep as little as possible: no accounts, no recordings, no lists of who joined. This policy explains the
            little that does exist, who can see it, and for how long. HowdyFace is run by {LEGAL.operator}, an individual based in{" "}
            {LEGAL.country} (&quot;HowdyFace&quot;, &quot;we&quot;, &quot;us&quot;). Questions: <Mail />.
          </p>
          <div className="mt-4">
            <ReviewNote>
              this policy was written to match how HowdyFace actually works. Before relying on it, have a lawyer familiar with India&apos;s
              Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000 and its rules confirm it.
            </ReviewNote>
          </div>
        </>
      }
    >
      <Section id="short" title="The short version">
        <ul>
          <li>
            <strong>Calls are end-to-end encrypted.</strong> Your video, voice and name are encrypted on your device with a key that travels
            only inside the invite link. Neither we nor our video provider can see or hear a call.
          </li>
          <li>
            <strong>Nothing is recorded</strong>, transcribed or saved. There are no accounts, no chat history and no participant lists.
          </li>
          <li>
            <strong>What little we hold about a call is deleted when it ends</strong>, and after 4 hours at the latest.
          </li>
          <li>
            <strong>No ads, no analytics, no tracking, no cookies.</strong> We never sell anything about you.
          </li>
          <li>
            Our providers still see technical facts needed to carry a call, such as your IP address and when you connected. Details below.
          </li>
        </ul>
      </Section>

      <Section id="call" title="During a call">
        <ul>
          <li>
            <strong>Your camera, microphone and screen</strong> are used only while you are in a call and only if you turn them on. They go,
            encrypted, through our video provider LiveKit to the other people in the call. LiveKit forwards them without being able to decrypt
            them, and doesn&apos;t store them.
          </li>
          <li>
            <strong>Your name</strong> is whatever you type on the join page. It is sent, encrypted, only to the other people in the call.
            If the host has turned on the waiting room, your name also passes through our server so the host can see who is asking to join;
            it is deleted once they answer, and within 10 minutes at most.
          </li>
          <li>
            <strong>The encryption key</strong> is made in the host&apos;s browser and travels only in the part of the invite link after the
            &quot;#&quot;. Browsers never send that part to a website, so we never receive it. Anyone you give the full link to gets the key,
            and chat apps and browser history may keep the link.
          </li>
        </ul>
      </Section>

      <Section id="we-hold" title="What we hold, and for how long">
        <ul>
          <li>
            <strong>A record of each call</strong>: a random ID, the kind of call, the waiting-room setting, and one-way scrambled forms
            (hashes) of its invite code and host key, never the codes themselves. Deleted when the call ends, and after 4 hours at the latest.
          </li>
          <li>
            <strong>An &quot;ended&quot; marker</strong> with only the call&apos;s ID, so an old link can say the call is over. Deleted after 24
            hours.
          </li>
          <li>
            <strong>Waiting-room requests</strong>: the name you typed, until the host answers, and 10 minutes at most.
          </li>
          <li>
            <strong>Rate-limit counters</strong>, to stop abuse such as guessing invite codes: a scrambled form of your IP address (not the
            address itself) and a count. Deleted after 1 minute to 1 hour.
          </li>
        </ul>
        <p>We don&apos;t keep logs of names, invite codes, keys or IP addresses ourselves.</p>
      </Section>

      <Section id="device" title="On your device">
        <ul>
          <li>Your browser remembers the name you last typed, so you don&apos;t have to type it again. You can clear it with your browser&apos;s site data.</li>
          <li>If you start a call, the host key is kept in that browser tab until you close it.</li>
          <li>
            If you add HowdyFace to your home screen, nothing about your calls is stored offline: the app always loads fresh.
          </li>
        </ul>
      </Section>

      <Section id="providers" title="Service providers">
        <p>These companies carry HowdyFace. Each sees only what it needs:</p>
        <ul>
          <li>
            <strong>LiveKit</strong> (video server): your IP address, random identifiers for you and the call, when you connected, and
            connection quality, kept in its records for up to 60 days, stored in the EU. It relays the encrypted call but can&apos;t read it,
            and never gets your name.
          </li>
          <li>
            <strong>Vercel</strong> (hosts the website): your IP address and the pages you open (which contain the call&apos;s ID or invite
            code, never its key), in short-lived logs kept for up to a day.
          </li>
          <li>
            <strong>Upstash</strong> (temporary database, in Mumbai): the records listed above, which expire as described.
          </li>
          <li>
            <strong>Cloudflare</strong> answers lookups for our domain name but doesn&apos;t carry the traffic.
          </li>
        </ul>
        <ReviewNote>confirm the cross-border transfer position for LiveKit (EU) under the DPDP Act, and sign LiveKit&apos;s data processing agreement.</ReviewNote>
      </Section>

      <Section id="share" title="When we share anything">
        <p>
          We don&apos;t sell or share personal data, and we have no advertisers. We would give the authorities only what we actually hold (see
          above), and only when the law requires it. We can&apos;t give anyone the contents of a call, because we never have them.
        </p>
      </Section>

      <Section id="rights" title="Your rights">
        <p>
          Under India&apos;s Digital Personal Data Protection Act you can ask what we hold about you, and ask us to correct or erase it. Because
          HowdyFace has no accounts and deletes call data within hours, there is usually nothing left to find by the time you ask, but write to{" "}
          <Mail /> and we will check and answer within 30 days.
        </p>
      </Section>

      <Section id="children" title="Children">
        <p>
          HowdyFace is only for people aged <strong>{LEGAL.minimumAge} or older</strong>. If you believe a child is using it, tell us at <Mail />.
        </p>
      </Section>

      <Section id="security" title="Security">
        <p>
          Calls are end-to-end encrypted, and everything else travels over HTTPS. Secrets are stored only as hashes, and every piece of data
          has an expiry. No system is perfectly secure; if you find a problem, please tell us privately at <Mail />.
        </p>
      </Section>

      <Section id="changes" title="Changes to this policy">
        <p>
          Each version has a number and a date at the top. If we change something that matters, we will say so on the home page before it takes
          effect.
        </p>
      </Section>

      <Section id="contact" title="Contact and complaints">
        <p>
          Write to <Mail />. Our Grievance Officer and how complaints are handled are on the <Link href="/contact">Contact</Link> page.
        </p>
      </Section>
    </LegalPage>
  );
}
