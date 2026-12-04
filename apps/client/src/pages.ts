// Title and description of each page with its own URL. App.tsx sets them as you move around,
// and the build writes them into each page's HTML (vite.config.ts), which is what search
// engines and link previews read.

export const PAGES = {
  main: {
    path: '/',
    title: 'Fake King Fake Crown — play free online (unofficial One King One Crown adaptation)',
    description:
      'Fake King Fake Crown is a free browser adaptation of One King One Crown, the 4–8 player party game of gold, bribes and betrayal. No download, one phone each.',
  },
  rules: {
    path: '/rules',
    title: 'How to play Fake King Fake Crown — rules and every card',
    description:
      'The rules of Fake King Fake Crown (adapted from One King One Crown) explained: rounds, negotiation, changing the King, and every card in the King and noble decks.',
  },
} as const;
