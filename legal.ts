export const CURRENT_TERMS_VERSION = '1.0';

export interface LegalSection {
  heading: string;
  body: string[];
}

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: '1. Eligibility (18+ Only)',
    body: [
      'You must be at least 18 years old (or the age of majority in your jurisdiction, if higher) to create an account and use Knows Ball.',
      'By checking the age confirmation box and entering the app, you represent and warrant that you meet this age requirement.',
    ],
  },
  {
    heading: '2. Entertainment & Skill Trivia Only',
    body: [
      'Knows Ball is a free-to-play football knowledge game intended strictly for entertainment. Points, rankings, streaks, and leaderboard positions have zero cash value and cannot be exchanged, redeemed, or wagered.',
      'Nothing on Knows Ball constitutes gambling, betting, or financial advice.',
    ],
  },
  {
    heading: '3. Accounts & Usernames',
    body: [
      'Access requires signing in with a verified Google account and selecting an alphanumeric username (3–20 letters and numbers, no spaces or special characters).',
      'Usernames must not impersonate others, contain hate speech, profanity, or illegal content. You are responsible for all activity carried out under your account.',
    ],
  },
  {
    heading: '4. Fair Play & Prohibited Conduct',
    body: [
      'You agree not to automate guesses, exploit bugs, manipulate leaderboards or daily challenges, harass other players, send spam friend requests, or interfere with real-time matchmaking servers.',
      'We may suspend, reset stats for, or remove accounts that violate these rules without prior notice.',
    ],
  },
  {
    heading: '5. Trivia Content & Accuracy',
    body: [
      'Top-10 football trivia boards are generated dynamically using historical football records. While we strive for accuracy, statistics and rankings may occasionally contain errors or omissions.',
      'Football club, league, and tournament names are used solely for historical trivia reference; Knows Ball is not affiliated with or endorsed by FIFA, UEFA, or any domestic league.',
    ],
  },
  {
    heading: '6. Disclaimers & Limitation of Liability',
    body: [
      'Knows Ball is provided "as is" and "as available" without warranties of any kind, express or implied, including uptime, uninterrupted multiplayer availability, or fitness for a particular purpose.',
      'To the maximum extent permitted by law, Knows Ball and its operators shall not be liable for any indirect, incidental, or consequential damages arising from your use of the service.',
    ],
  },
  {
    heading: '7. Updates & Termination',
    body: [
      'We may update these Terms from time to time. Continued use after updates constitutes acceptance, and material changes may require re-confirmation at sign-in.',
      'You may stop using the service at any time by signing out.',
    ],
  },
];

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: '1. Data We Collect',
    body: [
      'When you sign in with Google, we store your Google account UID, verified email address (kept strictly private to your account), chosen alphanumeric username, and your acceptance of these policies (including version and timestamp).',
      'As you play, we record match outcomes, scores, accuracy metrics, daily challenge attempts, and persistent friend relationships.',
    ],
  },
  {
    heading: '2. How Your Data Is Visibility-Scoped',
    body: [
      'Your email address is never exposed publicly or shared with other players.',
      'Only your chosen username, game stats, leaderboard totals, daily challenge score, and live online/in-match presence are visible to other signed-in players.',
    ],
  },
  {
    heading: '3. Real-Time Presence & Multiplayer',
    body: [
      'Live WebSocket connections track whether you are currently online or in a match solely to power random matchmaking, friend status indicators, and direct challenge popups.',
    ],
  },
  {
    heading: '4. Cookies & Local Preferences',
    body: [
      'We use minimal browser storage strictly for authentication state and interface preferences such as sound effects mute settings.',
    ],
  },
  {
    heading: '5. Security & Retention',
    body: [
      'Access to your account and gameplay records is enforced through authenticated server-side Firestore Security Rules and owner-only privacy boundaries.',
      'Match records and daily challenge entries are stored as immutable gameplay history.',
    ],
  },
];

export const GUIDELINES_SECTIONS: LegalSection[] = [
  {
    heading: '1. Respect Your Rivals',
    body: [
      'Treat opponents and friends respectfully. Choose a clean, welcoming username and avoid spamming friend requests or challenges.',
    ],
  },
  {
    heading: '2. Play Clean',
    body: [
      'No scripts, bots, answer scraping, multiple-account boosting, or intentional stat manipulation.',
    ],
  },
  {
    heading: '3. Honest Competition',
    body: [
      'Daily challenges are one shot per player per day—compete fairly and let your football knowledge speak for itself.',
    ],
  },
];
