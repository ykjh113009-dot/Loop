import { StaticPage } from "@/components/static-page";
import { AGREEMENT_DATE, AGREEMENT_VERSION } from "@/lib/agreement";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <StaticPage title="Terms of Service">
      <p>These Terms explain how you may use Loop, the school community platform. Together with the <a href="/privacy" className="underline">Privacy notice</a> and the <a href="/rules" className="underline">Community rules</a> they form the Loop agreement. They apply to every user: students, teachers, club leaders, moderators and admins.</p>
      <p className="text-sm text-black/55">Version {AGREEMENT_VERSION} · {AGREEMENT_DATE}</p>

      <h2>1. Who can use Loop</h2>
      <ul>
        <li>Loop is for authorised members of participating schools. Give accurate information and follow the age, verification and permission rules that apply to you.</li>
        <li>If you are under 18, or cannot legally agree to terms alone, a parent, guardian or other legal representative must give the permission the law requires.</li>
        <li>We can refuse or limit registrations that are false, unauthorised or do not meet these rules.</li>
        <li>We aim to follow the laws that apply in Palestine and any other mandatory law that applies to you or your school. Nothing here removes a right you cannot lawfully give up.</li>
      </ul>

      <h2>2. Your account</h2>
      <ul>
        <li>Keep your password private, do not share your account and do not pretend to be anyone else.</li>
        <li>Do not use anyone else&apos;s account.</li>
        <li>Tell your school contact straight away if you think your account has been taken over.</li>
      </ul>

      <h2>3. Your content</h2>
      <ul>
        <li>You keep ownership of what you create. You give Loop limited, non-exclusive, free permission to store, copy, show and share it as needed to run Loop, to the audience you or your school chose, and to process, check (moderate), secure and back it up.</li>
        <li>That permission does not make Loop the owner, and it does not allow advertising or other commercial use of your content without a separate permission where the law requires one.</li>
        <li>You confirm that you have the right to post what you post, that it does not knowingly break anyone&apos;s privacy or copyright, and that you have the permission needed from people who can be identified in it.</li>
      </ul>

      <h2>4. Loop&apos;s own materials</h2>
      <p>Loop&apos;s name, logo, software and design belong to their owners. Do not copy, change, reverse-engineer or use them commercially without permission, except where the law allows.</p>

      <h2>5. Study resources and tutors</h2>
      <p>Loop hosts past papers, notes, guides and a tutor directory. We do not promise that every resource is correct, complete or right for you, so check material before you rely on it. Tutors are responsible for the truth of their qualifications and descriptions. Loop does not promise exam results or tutoring outcomes.</p>

      <h2>6. Other services, and availability</h2>
      <ul>
        <li>Loop relies on other providers for hosting, sign-in and notifications. They have their own terms, and we are not responsible for what they do beyond what the law makes us responsible for.</li>
        <li>We try to keep Loop running, but cannot promise it will always be available. Maintenance, faults, security problems, outages at other providers or legal requirements can interrupt it. We may change, pause or stop features when we reasonably need to.</li>
        <li>Posts, announcements and shared material come from users and schools. We do not guarantee they are accurate.</li>
      </ul>

      <h2>7. What Loop is not</h2>
      <p>Loop does not replace your school&apos;s administration, emergency services, professional advice, official safeguarding procedures, official academic records or legally required school notices. Schools stay responsible for their own policies and duties.</p>

      <h2>8. Schools and admins</h2>
      <ul>
        <li>Each school is responsible for its own authorisations, the admins it appoints, its own rules, safeguarding contacts and legal duties. A separate agreement between a school and the Loop operator may set out how data is handled.</li>
        <li>Admins and moderators may use their powers only for proper school and platform purposes. They must not look at information they are not allowed to see, share private student information, misuse moderation, use their tools in personal disputes or give anyone else access they should not have.</li>
        <li>Each school is responsible for its own decisions and staff. This does not remove any responsibility Loop itself has under the law.</li>
      </ul>

      <h2>9. Rules and enforcement</h2>
      <p>Everyone must follow the <a href="/rules" className="underline">Community rules</a>. Loop and authorised school staff can remove content, limit features, warn, suspend or close accounts, and pass serious cases to the right people or authorities. If someone may be in danger, action can be taken immediately. We may keep records needed for a safety investigation or by law.</p>

      <h2>10. Liability</h2>
      <ul>
        <li>As far as the law allows, the Loop operator and the people working for it are not liable for indirect or knock-on losses from using Loop, or for losses caused by outages or failures outside our reasonable control.</li>
        <li>Loop cannot promise that every user will follow the rules or that harmful content will be found and removed at once.</li>
        <li>Nothing here limits liability that cannot lawfully be limited, including mandatory consumer, privacy and child-protection rights, fraud, or deliberate wrongdoing. Nothing here hands Loop&apos;s own legal duties over to users, parents or schools.</li>
        <li>You can be held responsible, as far as the law allows, for loss that comes directly from your own unlawful actions, deliberate misuse or serious breach of these Terms. You are not responsible only because someone used your account without your permission or because of things outside your control.</li>
      </ul>

      <h2>11. Closing an account</h2>
      <p>We may suspend or close an account for serious breaches, unauthorised access, fraud or safety, legal or security reasons. You can ask to close your own account in your settings or through your school. After an account closes, personal information is deleted, anonymised or kept as the Privacy notice and the law allow, and it can remain in backups for a short time.</p>

      <h2>12. Changes</h2>
      <p>We may update these documents as Loop grows or the law changes. We will tell you about important changes in Loop or by another suitable way, and we will ask you to accept again where the law or the size of the change requires it. Carrying on using Loop does not replace consent that the law says must be given expressly.</p>

      <h2>13. Law and disputes</h2>
      <p>These Terms are read under Palestinian law, together with any mandatory protections that apply to you, your school or the data involved. Disputes go to the competent courts or authorities under the usual rules.</p>

      <p className="rounded-xl bg-black/5 p-3 text-sm">Operator and legal contact: <em>to be published before public launch.</em></p>
    </StaticPage>
  );
}
