import { StaticPage } from "@/components/static-page";
import { AGREEMENT_DATE, AGREEMENT_VERSION } from "@/lib/agreement";

export const metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  return (
    <StaticPage title="Privacy notice">
      <p>This page explains, in plain words, what Loop stores, why, and who can see it. It is part of the Loop agreement, together with the <a href="/terms" className="underline">Terms of Service</a> and the <a href="/rules" className="underline">Community rules</a>.</p>
      <p className="text-sm text-black/55">Version {AGREEMENT_VERSION} · {AGREEMENT_DATE}</p>

      <h2>Who can use Loop</h2>
      <p>Only authorised members of a participating school who sign in with their school Google account. Nothing on Loop is public, and search engines are told not to list it.</p>

      <h2>What we store</h2>
      <ul>
        <li>Your name and school email (from your school Google account), your school, grade, class, house and role.</li>
        <li>Your avatar or profile photo, your short bio and interests.</li>
        <li>What you post and send: posts, comments, reactions, polls, photos, daily Looped photos, newspaper articles and yearbook pages and notes.</li>
        <li>Clubs you join, events you RSVP to, and volunteering hours.</li>
        <li>Reports you send, and moderation actions.</li>
        <li>Tutoring requests, Tawjihi questions and answers, suggestions, challenge entries and library contributions.</li>
        <li>Your points and badges, and which polls and elections you voted in (other people can&apos;t see what you chose).</li>
        <li>Messages you send to the school counselor.</li>
        <li>Technical information needed to keep Loop safe: sign-in and security records, and basic device and browser details.</li>
      </ul>
      <p>We do <strong>not</strong> collect phone numbers, home addresses, birthdays, your location or your Google profile photo, and we do not collect anything we do not need.</p>

      <h2>Why we use it</h2>
      <ul>
        <li>To create your account, check you belong to the school and run the features you use.</li>
        <li>To show your content to the people who are allowed to see it.</li>
        <li>To run activities, events, points and rewards.</li>
        <li>To prevent abuse and fraud, look into reports, provide support and keep the platform secure.</li>
        <li>To follow the law when it requires us to.</li>
      </ul>
      <p>We use your information only where there is a proper basis for it, such as your consent (or your parent or guardian&apos;s), what is needed to run the service you joined, or a legal duty. Where we rely on consent, you can withdraw it.</p>

      <h2>Who can see what</h2>
      <ul>
        <li><strong>Students at your school</strong> see your name, grade, avatar, bio, interests, clubs and posts. Students at other schools see nothing.</li>
        <li>Depending on the feature, content can also be seen by a club or group, or by authorised school staff. Think about who can see something before you post it: people who can see it can copy it.</li>
        <li><strong>Private messages</strong> are seen by the people in the chat. If a message is reported, a copy of that one message is shown to school admins. Specially authorised staff may read a reported conversation when it is needed for safety or to investigate a serious report. We cannot promise that private messages are closed to every member of staff in every situation.</li>
        <li><strong>School admins</strong> can see students&apos; email addresses to manage accounts.</li>
        <li><strong>Your points</strong> are only visible to you. The leaderboard shows totals per grade or house, never per student.</li>
        <li><strong>Votes</strong> are secret. Nobody can see who you voted for.</li>
        <li><strong>Counselor messages</strong> can only be read by you and the school counselor, not by admins or moderators.</li>
        <li><strong>Suggestions</strong> are read by the student council and school admins.</li>
        <li><strong>Looped photos</strong> are deleted after about 30 days unless you choose to keep them. Small thumbnails stay.</li>
      </ul>

      <h2>Sharing</h2>
      <p>We do not sell personal information. We share it only with your school and its authorised admins, with the technology providers that host and run Loop (hosting, storage, sign-in, notifications and security), and with the authorities where the law requires. Those providers must keep it confidential and secure. Information is not given to advertisers or sponsors for their own marketing. If Loop shows school announcements or sponsored banners, that does not mean your data is passed to the sponsor. We may use totals that do not identify anyone to see how Loop is being used.</p>

      <h2>Where it is stored</h2>
      <p>Data is stored with Supabase (a database service) on servers in the EU, and the website runs on Vercel. That means your information is processed outside Palestine. We apply the protections and approvals the law requires for that.</p>

      <h2>Security</h2>
      <p>We limit who can get to data, protect sign-in, keep backups and review security. No online service can promise perfect security. If something goes wrong we will look into it, fix it, and tell the people affected as the law requires.</p>

      <h2>How long we keep it, and your rights</h2>
      <p>We keep information only as long as it is needed for the reasons above, or as the law requires. When students leave the school, their accounts are removed. Some records can be kept longer where needed for safety, to settle a dispute or by law, and may stay in backups for a short time.</p>
      <p>You, or your parent or guardian, can ask to see your information, correct it, limit how it is used, withdraw consent, or ask for it to be deleted. Ask your school admin. A dedicated privacy contact will be published before public launch.</p>

      <h2>Children and young people</h2>
      <p>Many people on Loop are under 18. Where the law requires a parent or guardian to agree, we ask for it, and a school&apos;s approval alone does not replace it. Some features can be limited until that is done.</p>

      <p className="rounded-xl bg-black/5 p-3 text-sm">Operator and legal contact: <em>to be published before public launch.</em></p>
    </StaticPage>
  );
}
