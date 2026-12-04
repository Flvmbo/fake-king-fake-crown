import { useEffect } from 'react';
import { CardPeek } from './components/CardPeek';
import { Notice } from './components/Overlays';
import { PAGES } from './pages';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { Rules } from './screens/Rules';
import { Table } from './screens/Table';
import { useGame } from './store';

export function App() {
  const screen = useGame((s) => s.screen);
  const session = useGame((s) => s.session);
  const room = useGame((s) => s.room);
  const game = useGame((s) => s.game);
  const restoring = useGame((s) => s.restoring);
  const watching = useGame((s) => s.watching);

  useEffect(() => {
    const { title, description } = PAGES[screen];
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  }, [screen]);

  let page;
  if (screen === 'rules') page = <Rules />;
  else if (!session && restoring) page = <p className="restoring">Finding your seat…</p>;
  else if (!session && !watching) page = <Home />;
  else if (room?.started && game) page = <Table game={game} />;
  else page = <Lobby />;

  return (
    <>
      <Notice />
      {page}
      <CardPeek />
    </>
  );
}
