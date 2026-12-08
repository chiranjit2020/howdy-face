import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail, ReviewNote, Section } from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Use · HowdyFace",
  description: "The agreement between you and HowdyFace: who may use it, how calls work, and what is not allowed.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Use"
      current="/terms"
      intro={
        <>
          <p>
            These terms are the agreement between you and {LEGAL.operator}, who runs HowdyFace from {LEGAL.country} (&quot;HowdyFace&quot;,
            &quot;we&quot;, &quot;us&quot;). They cover the video-calling website at {LEGAL.site}. HowdyFace is a companion to Howdy,
            run by the same person, but you don&apos;t need a Howdy account to use it. We have kept these terms short and plain.
          </p>
          <div className="mt-4">
            <ReviewNote>
              these terms were written to match how HowdyFace actually works today. Have a lawyer familiar with Indian law review them, in
              particular the sections marked like this one, before relying on them.
            </ReviewNote>
          </div>
        </>
      }
    >
      <Section id="agreeing" title="Agreeing to these terms">
        <p>
          By starting or joining a call, you agree to these terms and to the <Link href="/privacy">Privacy Policy</Link>. If you don&apos;t
          agree, please don&apos;t use HowdyFace.
        </p>
      </Section>

      <Section id="who" title="Who can use HowdyFace">
        <ul>
          <li>
            You must be <strong>{LEGAL.minimumAge} or older</strong>.
          </li>
          <li>You must be able to form a binding agreement, and not be barred from using HowdyFace by law.</li>
        </ul>
      </Section>

      <Section id="how" title="How HowdyFace works">
        <ul>
          <li>
            <strong>No accounts.</strong> Anyone can start a call and get an invite link. Anyone who opens that link can ask to join.
          </li>
          <li>
            <strong>Calls are temporary.</strong> A call ends when its host ends it, a couple of minutes after everyone has left, and in any
            case after 4 hours. Its link then stops working for good.
          </li>
          <li>
            <strong>Calls are end-to-end encrypted and never recorded by us.</strong> The key is made in the host&apos;s browser and travels
            only inside the invite link, so neither we nor our video provider can see or hear a call. The{" "}
            <Link href="/privacy">Privacy Policy</Link> explains what we and our providers do see.
          </li>
          <li>
            <strong>It is free</strong>, and runs on our providers&apos; free plans. It may sometimes be busy or unavailable, for example when
            a monthly limit runs out.
          </li>
        </ul>
      </Section>

      <Section id="links" title="Your calls and your links">
        <ul>
          <li>
            <strong>The link is the key.</strong> Whoever has the full invite link can join and take part. Share it only with the people you
            mean to invite. If it goes further than you meant, reset it from the call&apos;s menu: the old link stops working and the call
            moves to a new key.
          </li>
          <li>
            <strong>The host is in charge of the call.</strong> They can ask people to wait before joining, remove someone, reset the link
            and end the call for everyone. If you are removed, don&apos;t try to come back.
          </li>
          <li>
            <strong>What people say and show in a call is their own responsibility</strong>, not ours. We can&apos;t see it, and we
            don&apos;t check it.
          </li>
        </ul>
      </Section>

      <Section id="recording" title="Recording other people">
        <p>
          HowdyFace never records calls. A website can&apos;t stop someone from recording their own screen, or from filming it with another
          device. Don&apos;t record, screenshot or share anyone from a call without their permission, and never where the law forbids it.
        </p>
      </Section>

      <Section id="not-allowed" title="What is not allowed">
        <p>When you use HowdyFace, don&apos;t:</p>
        <ul>
          <li>show, share or say anything illegal, or anything that sexualises children, in any way;</li>
          <li>share intimate images of anyone without their consent;</li>
          <li>harass, threaten, bully or stalk anyone, or stir up hatred or violence against anyone;</li>
          <li>pretend to be someone you are not, to deceive or cheat people;</li>
          <li>
            share anything obscene, defamatory, invasive of someone&apos;s privacy, or that threatens the unity, integrity, defence, security
            or sovereignty of India or public order;
          </li>
          <li>join calls you weren&apos;t invited to, or try to guess invite links or codes;</li>
          <li>
            use bots or scripts to start or join calls, or try to get around rate limits, removals or the waiting room;
          </li>
          <li>
            probe, scan, break or overload HowdyFace. If you find a security problem, please report it privately to <Mail />, and we will
            thank you for it;
          </li>
          <li>copy, sell or resell HowdyFace itself, or pass off anything as coming from HowdyFace when it doesn&apos;t.</li>
        </ul>
        <ReviewNote>
          align this list with the categories of prohibited content in Rule 3(1)(b) of the IT (Intermediary Guidelines and Digital Media
          Ethics Code) Rules, 2021, as amended.
        </ReviewNote>
      </Section>

      <Section id="reports" title="Reports and what we can do">
        <p>
          If someone breaks these terms in a call, tell us at <Mail /> (see <Link href="/contact">Contact</Link>). Because calls are encrypted
          and not recorded, we can&apos;t look back at what happened. What we can do:
        </p>
        <ul>
          <li>end a call that is still going, which also kills its link;</li>
          <li>
            answer lawful requests from the authorities with the little we have, described in the{" "}
            <Link href="/privacy">Privacy Policy</Link>.
          </li>
        </ul>
        <p>A person reads every report and decides what to do. We try to be fair and proportionate.</p>
      </Section>

      <Section id="ours" title="HowdyFace's own things">
        <p>
          The HowdyFace and Howdy names, logos, artwork and design belong to us. HowdyFace&apos;s source code is published under the MIT
          licence, which lets you reuse the code, but not our names or logos. Ideas or feedback you send us are welcome; we may use them
          without owing you anything.
        </p>
      </Section>

      <Section id="changes" title="Changes to HowdyFace and to these terms">
        <p>
          HowdyFace is young and will change. We may add, change or remove features. Each version of these terms has a number and a date at
          the top. If we change something that matters, we will say so on the home page before it takes effect. Using HowdyFace after that
          means you accept the new version.
        </p>
      </Section>

      <Section id="disclaimers" title="Disclaimers">
        <p>
          HowdyFace is provided <strong>&quot;as is&quot; and &quot;as available&quot;</strong>. We work hard to keep it running, private and
          safe, but we can&apos;t promise that it will always be available, that every call will connect, or that it will be free of errors.
          Don&apos;t rely on it for emergencies: it can&apos;t call emergency services.
        </p>
        <p>Nothing in these terms limits any rights you have by law that can&apos;t be limited.</p>
      </Section>

      <Section id="liability" title="Limits on our liability">
        <p>As far as the law allows:</p>
        <ul>
          <li>we are not liable for indirect or consequential losses, lost profits or lost data, or for what other people say or do in calls;</li>
          <li>
            our total liability to you for any claim about HowdyFace is limited to <strong>INR 1,000</strong>, or the amount you paid us in the
            12 months before the claim, whichever is higher. HowdyFace is free, so in practice this is INR 1,000.
          </li>
        </ul>
        <p>This doesn&apos;t limit liability for fraud, for death or personal injury caused by negligence, or for anything else the law doesn&apos;t allow us to limit.</p>
        <ReviewNote>
          confirm the enforceability of the liability cap and the disclaimers under the Indian Contract Act, 1872 and the Consumer Protection
          Act, 2019, and adjust them for any other country HowdyFace serves.
        </ReviewNote>
      </Section>

      <Section id="law" title="Governing law and disputes">
        <p>
          These terms are governed by the laws of India. If we disagree about something, please write to us first: most things can be sorted
          out that way. If we can&apos;t resolve it, the courts of India have jurisdiction.
        </p>
        <ReviewNote>choose the city whose courts have exclusive jurisdiction, and decide whether to offer mediation or arbitration first.</ReviewNote>
      </Section>

      <Section id="contact" title="Contact">
        <p>
          Questions about these terms: <Mail />. For complaints and reports, see <Link href="/contact">Contact</Link>.
        </p>
        <p>
          {LEGAL.operator}, {LEGAL.country}.
        </p>
      </Section>
    </LegalPage>
  );
}
