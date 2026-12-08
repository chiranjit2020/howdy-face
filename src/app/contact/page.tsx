import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail, ReviewNote, Section } from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Contact · HowdyFace",
  description: "How to reach HowdyFace, report a call, raise a complaint with the Grievance Officer, or report a security problem.",
};

export default function ContactPage() {
  return (
    <LegalPage
      title="Contact"
      current="/contact"
      intro={
        <p>
          HowdyFace is run by one person, {LEGAL.operator}, in {LEGAL.country}. Every message is read by a person. Write to <Mail /> for
          anything below.
        </p>
      }
    >
      <Section id="report" title="Report a call">
        <p>If someone broke the <Link href="/terms">Terms</Link> in a call, email us with:</p>
        <ul>
          <li>
            <strong>the call&apos;s code</strong>: the letters in the link, like <span className="whitespace-nowrap font-mono text-[0.875rem]">kmtp-wqrs-bhdz</span>.
            Leave out everything after the &quot;#&quot;: that part is the call&apos;s encryption key, and we don&apos;t need it;
          </li>
          <li>roughly when it happened, and what happened.</li>
        </ul>
        <p>
          If the call is still going, we can end it, which also kills its link. Calls are encrypted and never recorded, so we can&apos;t look
          back at what was said or shown. If someone is in danger, contact the police first (112 in India).
        </p>
      </Section>

      <Section id="grievance" title="Grievance Officer">
        <p>For a complaint about HowdyFace, about how we handle personal data, or about something that happened in a call:</p>
        <ul>
          <li>
            <strong>Name:</strong> {LEGAL.operator}
          </li>
          <li>
            <strong>Email:</strong> <Mail />
          </li>
        </ul>
        <p>
          We acknowledge every complaint within 24 hours and aim to resolve it within 15 days. If you aren&apos;t satisfied with our answer, you
          may complain to the Data Protection Board of India.
        </p>
        <ReviewNote>
          confirm the Grievance Officer requirements that apply to HowdyFace under the IT (Intermediary Guidelines and Digital Media Ethics
          Code) Rules, 2021 and the DPDP Act, including response times and whether a postal address must be published.
        </ReviewNote>
      </Section>

      <Section id="privacy" title="Your data">
        <p>
          To ask what we hold about you, or to correct or erase it, write to <Mail />. We answer within 30 days. The{" "}
          <Link href="/privacy">Privacy Policy</Link> explains how little there is.
        </p>
      </Section>

      <Section id="security" title="Security problems">
        <p>
          Found a way to join a call you weren&apos;t invited to, read a call, or break HowdyFace? Please tell us privately at <Mail /> before
          telling anyone else, and give us a reasonable time to fix it. Don&apos;t access other people&apos;s calls or data while checking. We
          will thank you, and credit you if you like.
        </p>
      </Section>

      <Section id="other" title="Anything else">
        <p>
          Questions, ideas and feedback are welcome at the same address. HowdyFace is a companion to Howdy; for your Howdy account, use
          Howdy&apos;s own help pages.
        </p>
      </Section>
    </LegalPage>
  );
}
