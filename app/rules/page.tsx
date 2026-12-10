import { StaticPage } from "@/components/static-page";

export const metadata = { title: "Community rules" };

export default function RulesPage() {
  return (
    <StaticPage title="Community rules">
      <p>Loop is a school community. These rules apply to everyone who uses it, in every part of the platform: the feed, messages, Looped, the newspaper, the yearbook, clubs, events and everything else. Your school may add its own rules, and you must follow those too.</p>
      <p className="text-sm text-black/55">Version 1.0 · 10 December 2026</p>

      <h2>1. Respect everyone</h2>
      <ul>
        <li>Treat other people with dignity. No bullying, harassment, intimidation, threats, humiliation or discrimination.</li>
        <li>No hate about anyone&apos;s religion, family, background, looks or abilities.</li>
        <li>Don&apos;t spread rumours to damage someone&apos;s reputation, and don&apos;t share embarrassing content to scare or shame anyone.</li>
        <li>Don&apos;t contact someone again and again when they don&apos;t want it, and don&apos;t help others do it.</li>
        <li>Don&apos;t make accounts to mock or threaten people.</li>
      </ul>

      <h2>2. What you must not post</h2>
      <ul>
        <li>Sexual or explicit material of any kind, and anything that exploits children.</li>
        <li>Threats, or encouraging violence.</li>
        <li>False and harmful claims about a person.</li>
        <li>Graphic or disturbing content that doesn&apos;t belong in a school.</li>
        <li>Anything that encourages dangerous or illegal activity.</li>
        <li>Harmful links or files, spam, and adverts nobody approved.</li>
        <li>Swearing and rude content. Our filter holds back posts and messages with bad words until a moderator checks them.</li>
      </ul>

      <h2>3. Be yourself, keep your account safe</h2>
      <ul>
        <li>Use your real name. It is shown on everything you post. There is no anonymous posting.</li>
        <li>Don&apos;t pretend to be someone else, make fake accounts or sign up with false details.</li>
        <li>Never share your password or let anyone use your account. Never get into someone else&apos;s account or try to get around Loop&apos;s security.</li>
        <li>If you think someone else has your account, tell your school contact straight away.</li>
      </ul>

      <h2>4. Photos, videos and privacy</h2>
      <ul>
        <li>Respect the people in your photos and videos. Ask before you post someone, and take it down if they ask.</li>
        <li>Never post private recordings, intimate images, or someone&apos;s phone number, address, passwords or other personal details.</li>
        <li>Don&apos;t screenshot or forward private chats to embarrass anyone.</li>
        <li>Think about who can see what you post. People who can see it can copy it.</li>
      </ul>

      <h2>5. Messages</h2>
      <ul>
        <li>Use messages for real conversations. No threats, pressure, harassment, spam or pretending to be someone else.</li>
        <li>Asking a younger student for sexual content or pictures is never allowed.</li>
        <li>If someone bothers you in private messages, you can <strong>block</strong> them from their profile.</li>
        <li>Reported conversations can be read by specially authorised staff when it is needed to keep someone safe or to investigate a serious report.</li>
      </ul>

      <h2>6. Clubs, events and volunteering</h2>
      <ul>
        <li>Club leaders and student representatives must follow the school&apos;s approval rules, respect their members, protect members&apos; information and never misuse their extra powers.</li>
        <li>Give true information when you sign up for events and volunteering. Follow the instructions and respect everyone taking part.</li>
        <li>Don&apos;t use event or member lists for anything else.</li>
      </ul>

      <h2>7. Points, challenges and rewards</h2>
      <ul>
        <li>Be honest. Don&apos;t cheat to get points, ranks, rewards, ratings or challenge wins.</li>
        <li>Moderators check challenges and volunteering hours. False entries are removed, and rewards that were not earned fairly can be taken back.</li>
        <li>Points add up for your grade or house. Nobody else can see your own points.</li>
      </ul>

      <h2>8. Newspaper and yearbook</h2>
      <ul>
        <li>Articles, yearbook pages, notes and votes are checked before others see them. Being nominated or submitting something does not mean it will be published.</li>
        <li>Everything you submit must respect the privacy and dignity of everyone in it.</li>
      </ul>

      <h2>9. Study resources and tutors</h2>
      <ul>
        <li>Don&apos;t upload stolen, secret or unauthorised school material.</li>
        <li>Tutors must describe their qualifications and experience truthfully and must not pretend to be someone else.</li>
        <li>Check study material before you rely on it. Loop can&apos;t promise every resource is correct.</li>
      </ul>

      <h2>10. Buying, selling and fundraising</h2>
      <ul>
        <li>Don&apos;t sell, advertise, fundraise or promote anything unless it goes through the school or Loop approval process.</li>
        <li>For approved swaps and sales: meet only at school, during the school day, with no online payments. Only sell things that are yours and allowed at school. No food, medicine, phones that aren&apos;t yours, or anything dangerous.</li>
      </ul>

      <h2>11. Speak up</h2>
      <ul>
        <li>Every post, message, profile, club and event has a <strong>Report</strong> button. Reports are private: the person you report is not told who reported them.</li>
        <li>Report honestly and for a real reason. Reports made on purpose to hurt someone are against these rules too.</li>
        <li>If you or a friend is not OK, tell a teacher or counsellor you trust, use the report reason &quot;Someone may need help&quot;, or tap <strong>Talk to the counselor</strong> on the More page. Only you and the counselor can read those messages.</li>
      </ul>

      <h2>12. Keeping children safe</h2>
      <p>Grooming, exploitation, pressure, blackmail, sexual messages to minors and anything else that puts a child in danger are strictly forbidden. Serious cases are passed to the people in charge of safeguarding at the school, to parents or guardians where appropriate, and to the authorities where the law requires.</p>

      <h2>13. What happens if rules are broken</h2>
      <ul>
        <li>Moderators and authorised school staff can review content and look into reports.</li>
        <li>Depending on how serious it is, they can remove content, limit posting or commenting, give a warning, switch off a feature, suspend an account for 1, 7 or 30 days, or close an account for good.</li>
        <li>If someone may be in danger, action can be taken straight away, without a warning first.</li>
        <li>Records may be kept for a safety investigation, a dispute, or when the law requires.</li>
        <li>If you think a decision was wrong, ask your school admin. Where an appeal option is offered, you can ask for a review.</li>
        <li>Every moderation action is recorded.</li>
      </ul>

      <p className="text-sm text-black/55">These rules are part of the Loop agreement you accept when you join. If you are under 18, a parent or guardian may also have to give permission for some features.</p>
    </StaticPage>
  );
}
