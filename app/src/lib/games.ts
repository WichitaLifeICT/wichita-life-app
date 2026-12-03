/** Wichita Life Games (games.wichitalifeict.com). Each game is a section of that one page. */
export const GAMES_URL = 'https://games.wichitalifeict.com';

export type GameId = 'wheatle' | 'crossroads' | 'troll';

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
];

/**
 * `app=1` lets the games site trim its own header and footer when shown inside the app. `name` (first
 * name and last initial) is what Troll Patrol puts on its high-score board instead of asking for initials.
 */
export const gameUrl = (id: GameId, name?: string | null) =>
  `${GAMES_URL}/?app=1${name ? `&name=${encodeURIComponent(name)}` : ''}#${id}`;

/** "Landon Huslig" → "Landon H.", for public high-score boards. */
export function boardName(displayName?: string | null) {
  const parts = (displayName ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

/** The link to share a game: opens it in the app, or on the website. Carries your invite code. */
export const gameShareLink = (id: GameId, ref?: string | null) =>
  `https://app.wichitalifeict.com/game/${id}${ref ? `?ref=${ref}` : ''}`;

export const isGameId = (id: unknown): id is GameId => GAMES.some((g) => g.id === id);
