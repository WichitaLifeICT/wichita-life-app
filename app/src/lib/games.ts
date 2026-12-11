/** Wichita Life Games (games.wichitalifeict.com). Each game is a section of that one page. */
export const GAMES_URL = 'https://games.wichitalifeict.com';

export type GameId = 'wheatle' | 'crossroads' | 'troll' | 'seneca';

export const GAMES: { id: GameId; title: string; emoji: string; blurb: string; cadence: string; share: string }[] = [
  {
    id: 'wheatle',
    title: 'Wheatle',
    emoji: '🌾',
    blurb: 'Five letters, six guesses. Every answer means something in ICT.',
    cadence: 'New every morning',
    share: '🌾 Play today’s Wheatle with me, the Wichita word game: five letters, six guesses, every answer means something in ICT.',
  },
  {
    id: 'crossroads',
    title: 'Crossroads',
    emoji: '▦',
    blurb: 'A crossword pulled from Wichita history, streets and lore.',
    cadence: 'New every Friday',
    share: '▦ Try this week’s Crossroads with me, a crossword pulled from Wichita history, streets and lore.',
  },
  {
    id: 'troll',
    title: 'Troll Patrol',
    emoji: '🛁',
    blurb: 'Thirty seconds down the Arkansas in a bathtub. Grab trash, dodge geese.',
    cadence: 'Arcade · high scores',
    share: '🛁 Play Troll Patrol with me: thirty seconds down the Arkansas in a bathtub. Grab trash, dodge geese.',
  },
  {
    id: 'seneca',
    title: 'Seneca Street Liquor',
    emoji: '🚦',
    blurb: 'Help Maxx hop across busy traffic to the store. It gets faster every level.',
    cadence: 'Arcade · high scores',
    share: '🚦 Play Seneca Street Liquor with me: help Maxx hop across the traffic to the store. Can you beat my score?',
  },
];

/**
 * Games that are their own page on the Wichita Life site, with their own high scores (the app shows them
 * with MemberGameFrame; on the website /game/<id> goes straight to the page).
 */
export const SITE_GAMES: Partial<Record<GameId, { base: '/troll-patrol' | '/seneca-street-liquor'; background: string }>> = {
  troll: { base: '/troll-patrol', background: '#0d1826' },
  seneca: { base: '/seneca-street-liquor', background: '#0d1826' },
};

/**
 * `app=1` lets the games site trim its own header and footer when shown inside the app. (Troll Patrol
 * isn't played there anymore: it's a members-only page on the Wichita Life site, like pinball.)
 */
export const gameUrl = (id: GameId) => `${GAMES_URL}/?app=1#${id}`;

/** The link to share a game: opens it in the app, or on the website. Carries your invite code. */
export const gameShareLink = (id: GameId, ref?: string | null) =>
  `https://app.wichitalifeict.com/game/${id}${ref ? `?ref=${ref}` : ''}`;

export const isGameId = (id: unknown): id is GameId => GAMES.some((g) => g.id === id);
