import { GOLD_MAX, GOLD_STEP } from '@fkfc/engine';

const STEPS = Array.from({ length: GOLD_MAX / GOLD_STEP + 1 }, (_, i) => i * GOLD_STEP);

/** The character card's gold grid, with the eye token on your current amount. */
export function GoldTrack({ gold, king }: { gold: number; king: boolean }) {
  return (
    <div className="goldtrack" role="img" aria-label={`Your gold: ${gold}`}>
      <span className="goldtrack-role">{king ? 'King' : 'Noble'}</span>
      <ol>
        {STEPS.map((v) => (
          <li key={v} className={v === gold ? 'here' : v < gold ? 'below' : ''}>
            {v === gold ? <Eye /> : null}
            <span>{v}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The eye from the card art: a white almond with a black pupil. */
export function Eye({ className }: { className?: string }) {
  return (
    <svg className={`eye ${className ?? ''}`} viewBox="0 0 24 14" aria-hidden="true">
      <path d="M1 7C5 1.5 19 1.5 23 7C19 12.5 5 12.5 1 7Z" fill="#fff" />
      <circle cx="12" cy="7" r="3.6" fill="#000" />
    </svg>
  );
}
