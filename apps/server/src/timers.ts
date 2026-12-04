// Server-side clocks for one game: the negotiation phase and prompt answers.
// When one runs out, the room dispatches endNegotiation or promptTimeout to the engine.

import type { Action, GameState, RoomSettings } from '@fkfc/engine';

type Handle = ReturnType<typeof setTimeout>;

export class Timers {
  private negotiation: { handle: Handle; endsAt: number; round: number } | null = null;
  private prompt: { handle: Handle; endsAt: number; promptId: number } | null = null;
  /** Per play: restarts after each play, paused while a card waits on answers. */
  private turn: { handle: Handle; endsAt: number; key: string } | null = null;

  /** Time left on each clock while paused (players throwing dice), keyed as when running. */
  private paused: {
    negotiation: { left: number; round: number } | null;
    prompt: { left: number; promptId: number } | null;
    turn: { left: number; key: string } | null;
  } | null = null;

  constructor(private readonly dispatch: (action: Action) => unknown) {}

  /** Stops every clock, keeping the time left. Deadlines read as null until resumed. */
  pause(now = Date.now()): void {
    if (this.paused) return;
    this.paused = {
      negotiation: this.negotiation && {
        left: this.negotiation.endsAt - now,
        round: this.negotiation.round,
      },
      prompt: this.prompt && { left: this.prompt.endsAt - now, promptId: this.prompt.promptId },
      turn: this.turn && { left: this.turn.endsAt - now, key: this.turn.key },
    };
    this.clearNegotiation();
    this.clearPrompt();
    this.clearTurn();
  }

  /** Starts the paused clocks again with the time they had left. Follow with update(). */
  resume(now = Date.now()): void {
    const p = this.paused;
    this.paused = null;
    if (!p) return;
    if (p.negotiation) {
      this.negotiation = {
        round: p.negotiation.round,
        endsAt: now + p.negotiation.left,
        handle: setTimeout(
          () => {
            this.negotiation = null;
            this.dispatch({ type: 'endNegotiation' });
          },
          Math.max(0, p.negotiation.left),
        ),
      };
    }
    if (p.prompt) {
      this.prompt = {
        promptId: p.prompt.promptId,
        endsAt: now + p.prompt.left,
        handle: setTimeout(
          () => {
            this.prompt = null;
            this.dispatch({ type: 'promptTimeout' });
          },
          Math.max(0, p.prompt.left),
        ),
      };
    }
    if (p.turn) {
      this.turn = {
        key: p.turn.key,
        endsAt: now + p.turn.left,
        handle: setTimeout(
          () => {
            this.turn = null;
            this.dispatch({ type: 'turnTimeout' });
          },
          Math.max(0, p.turn.left),
        ),
      };
    }
  }

  /**
   * Starts or stops timers to match the game state. Call after every state change.
   * `resume` gives saved deadlines to use instead of fresh ones (after a server restart).
   */
  update(
    state: GameState,
    settings: RoomSettings,
    resume?: {
      negotiationEndsAt: number | null;
      promptEndsAt: number | null;
      turnEndsAt?: number | null;
    },
  ): void {
    if (state.phase === 'negotiation') {
      if (this.negotiation?.round !== state.round) {
        this.clearNegotiation();
        const endsAt = resume?.negotiationEndsAt ?? Date.now() + settings.negotiationSeconds * 1000;
        const ms = Math.max(0, endsAt - Date.now());
        this.negotiation = {
          round: state.round,
          endsAt,
          handle: setTimeout(() => {
            this.negotiation = null;
            this.dispatch({ type: 'endNegotiation' });
          }, ms),
        };
      }
    } else {
      this.clearNegotiation();
    }

    const promptId = state.pending?.prompt.id;
    if (promptId === undefined) {
      this.clearPrompt();
    } else if (this.prompt?.promptId !== promptId) {
      this.clearPrompt();
      const endsAt = resume?.promptEndsAt ?? Date.now() + settings.promptSeconds * 1000;
      const ms = Math.max(0, endsAt - Date.now());
      this.prompt = {
        promptId,
        endsAt,
        handle: setTimeout(() => {
          this.prompt = null;
          this.dispatch({ type: 'promptTimeout' });
        }, ms),
      };
    }
    this.updateTurn(state, settings, resume?.turnEndsAt);
  }

  deadlines(): {
    negotiationEndsAt: number | null;
    promptEndsAt: number | null;
    turnEndsAt: number | null;
  } {
    return {
      negotiationEndsAt: this.negotiation?.endsAt ?? null,
      promptEndsAt: this.prompt?.endsAt ?? null,
      turnEndsAt: this.turn?.endsAt ?? null,
    };
  }

  private updateTurn(state: GameState, settings: RoomSettings, resumeAt?: number | null): void {
    const live =
      settings.turnSeconds > 0 && state.phase === 'playing' && !state.pending && state.activePlayer;
    if (!live) {
      this.clearTurn();
      return;
    }
    const key = `${state.round}:${state.turnIndex}:${state.activePlayer}:${state.playsRemaining}`;
    if (this.turn?.key === key) return;
    this.clearTurn();
    const endsAt = resumeAt ?? Date.now() + settings.turnSeconds * 1000;
    this.turn = {
      key,
      endsAt,
      handle: setTimeout(
        () => {
          this.turn = null;
          this.dispatch({ type: 'turnTimeout' });
        },
        Math.max(0, endsAt - Date.now()),
      ),
    };
  }

  private clearTurn(): void {
    if (this.turn) clearTimeout(this.turn.handle);
    this.turn = null;
  }

  private clearNegotiation(): void {
    if (this.negotiation) clearTimeout(this.negotiation.handle);
    this.negotiation = null;
  }

  private clearPrompt(): void {
    if (this.prompt) clearTimeout(this.prompt.handle);
    this.prompt = null;
  }

  clear(): void {
    this.paused = null;
    this.clearNegotiation();
    this.clearPrompt();
    this.clearTurn();
  }
}
