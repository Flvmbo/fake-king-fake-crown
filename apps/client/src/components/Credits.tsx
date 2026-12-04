import { actions } from '../store';

export function Credits() {
  return (
    <footer className="credits">
      <p>
        Fake King Fake Crown is an unofficial fan adaptation of <em>One King One Crown</em> (
        <a href="https://www.onecrown.store">onecrown.store</a>), used under{' '}
        <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>. Free,
        non-commercial, not endorsed by the original designers.
      </p>
      <button className="btn-quiet" onClick={() => actions.showRules(true)}>
        How to play, and every card
      </button>
    </footer>
  );
}
