import { LegalPage } from '@/components/legal-page';

const CONTACT = 'update@wichitalifeict.com';
const MAIL = 'Wichita Life LLC, PO Box 782401, Wichita, KS 67278-2401';

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="November 9, 2026"
      intro="Wichita Life LLC (“Wichita Life”, “we”, “us”) runs the Wichita Life app and website at app.wichitalifeict.com. This policy explains what we collect, why, who helps us run the app, and the choices you have. We never sell your personal information."
      sections={[
        {
          heading: 'What we collect',
          body: [
            [
              'Account details: your email address and the display name you choose. If you sign in with Google, we receive your name, email and profile photo link from Google. If you use Sign in with Apple, we receive your name and an email address, which may be a private relay address Apple creates.',
              'What you do in the app: searches you type, events you save, giveaways you enter, meetups you RSVP to, groups you join, the interests you pick, your votes and suggestions in Wichita votes, community board posts and replies, the plans you make (including notes and your own spots you add) and who said they’re in, your friends and friend requests, your question-of-the-day streak, reports and blocks, feedback, suggestions and Spotlight nominations you send (nominations may include information about other people), your notification choices, and your invite code and who used it.',
              'Device and usage information: screens you view and buttons you tap, device type, operating system, app version, approximate location from your IP address, crash reports, and similar technical details. We use this to understand what’s useful and fix problems.',
              'Push notification token: if you allow notifications on your phone, a token that lets us send them.',
            ],
            'You can browse the app without an account. Without one we only collect the device and usage information above.',
          ],
        },
        {
          heading: 'How we use it',
          body: [
            [
              'To run your account and the features you use (saves, RSVPs, giveaway entries, plans, friends, the community board).',
              'To run giveaways: count entries, award bonus entries, draw winners and contact the winner by email.',
              'To share meetup details (like the venue) only with people who RSVP’d, and to let our hosts see who’s coming.',
              'To send notifications you’ve turned on, and to subscribe you to the Wichita Life newsletter when you tap Subscribe, leave “Also send me the Wichita Life newsletter” on when you join, or enter your email on the map (the holiday lights and pop-up bars maps ask for it before they open). To stop spam sign-ups, the map keeps a scrambled (hashed) version of your internet address for one day.',
              'To keep the community safe: review posts, handle reports and enforce our Terms.',
              'To improve the app using usage statistics.',
            ],
          ],
        },
        {
          heading: 'What other members can see',
          body: [
            'Other signed-in members can see your display name next to your community board posts and replies. They can’t see your email address. Meetup attendee lists are visible only to Wichita Life staff.',
            'Plans are private unless you share them. If you share a plan’s link, anyone with the link can see the plan, including its notes, and the first names of people who said they’re in. If you post a plan publicly (after a quick review by our team), anyone can see and copy it. If you show a plan to your friends or send it to them, those friends can see it. Saying you’re in on someone’s plan shows your first name to people who can see that plan. If you add your plans to your calendar, your calendar app fetches them from us with a private link; anyone you give that link to can see your plans and saved events, and you can make a new link in Account at any time.',
            'Friends: people you’re friends with can see your display name, the plans you show to friends or send them, the events you send them (with your first name and any note you add), and which events you’re interested in (shown as “Ana is interested”). Your friend link shows your first name to anyone who opens it. You can remove a friend or block someone at any time.',
            'Interested: when you tap Interested on an event, it’s saved to your account and added to the number of people interested, which anyone can see. We show the number, never who.',
            'Games with high scores (mini golf, pinball, Troll Patrol and Seneca Street Liquor): when you finish a hole or a game while signed in, your best score goes on that game’s leaderboard with your display name, which anyone can see.',
          ],
        },
        {
          heading: 'Companies that help us run the app',
          body: [
            'We share information with these service providers only so they can provide their service to us:',
            [
              'Supabase: hosts our database and handles sign-in.',
              'Google: if you choose “Continue with Google”.',
              'Apple: if you choose “Sign in with Apple”.',
              'PostHog: app usage analytics and crash reports.',
              'Resend: sends our sign-in emails.',
              'beehiiv: our email newsletter, only if you subscribe.',
              'Netlify: hosts the website.',
              'Expo, Apple and Google: deliver push notifications on phones.',
            ],
            'We may also share information if the law requires it, to protect people’s safety, or as part of a sale or merger of Wichita Life (this policy would still apply to your information).',
          ],
        },
        {
          heading: 'Your choices',
          body: [
            [
              'Change your display name and notification settings any time on your Account page.',
              'Turn off push notifications in the app or in your phone’s settings.',
              'Unsubscribe from the newsletter using the link at the bottom of any email.',
              'Delete your account on the Account page. This permanently deletes your profile, saves, RSVPs, giveaway entries and board posts.',
              `Ask us for a copy of your information, or to correct or delete it, by emailing ${CONTACT}. We honor these requests from anyone, wherever you live, and answer within 30 days.`,
            ],
          ],
        },
        {
          heading: 'How long we keep it',
          body: [
            'We keep your information while your account is open. When you delete your account, we delete your profile, saves, RSVPs, giveaway entries and posts from our database right away; backups and analytics records are cleared on our providers’ normal schedules. Feedback, suggestions and nominations you sent may be kept without the link to your account; email us to have them removed too. Content already shared in our newsletter or on social media can’t be recalled. We may keep records of giveaway winners as the law requires.',
          ],
        },
        {
          heading: 'Kids',
          body: [
            'Wichita Life is meant for adults and teens 13 and older. Giveaways may have a higher age limit in their official rules. If you believe a child under 13 has created an account, email us and we’ll delete it.',
          ],
        },
        {
          heading: 'Security',
          body: [
            'Information is encrypted in transit, and our database only lets each member read and change their own private information. No system is perfectly secure, so please let us know right away if you notice anything wrong. The app doesn’t respond to browser “Do Not Track” signals, because we don’t track you across other sites or apps.',
          ],
        },
        {
          heading: 'Changes and contact',
          body: [
            `If we make important changes to this policy, we’ll update the date above and tell you in the app. Questions? Email ${CONTACT} or write to ${MAIL}.`,
          ],
        },
      ]}
    />
  );
}
