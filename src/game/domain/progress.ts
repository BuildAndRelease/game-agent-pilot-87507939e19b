import type { GameSaveData } from "../../platform/types";

/** Coins banked per clearing of the whole 3-level adventure. */
export const CLEAR_BONUS = 500;
export const COIN_SCORE = 10;
export const TIME_SCORE_PER_SECOND = 5;
export const MAX_SCORE = 1_000_000;

export interface FinishedRunResult {
  /** Final run score computed by the game (see computeRunScore). */
  score: number;
  /** Wall-clock length of the run in milliseconds. */
  durationMS: number;
  /** Coins collected across all three levels. */
  coins: number;
  /** True when the player reached the flag of the final level. */
  cleared: boolean;
  /** Lives remaining when the run ended (0 on game over). */
  lives: number;
}

export interface ScoreInput {
  coins: number;
  /** Sum of remaining level seconds banked at each cleared flag. */
  timeBonusSeconds: number;
  cleared: boolean;
}

/**
 * score = coins × 10 + remaining time × 5 + clear bonus (500).
 * Only a cleared run receives the clear bonus; remaining seconds are banked
 * when each level's flag is reached, as in classic platformers.
 */
export function computeRunScore(input: ScoreInput): number {
  const coins = Math.max(0, Math.floor(input.coins));
  const timeBonus = Math.max(0, Math.floor(input.timeBonusSeconds));
  const score =
    coins * COIN_SCORE +
    timeBonus * TIME_SCORE_PER_SECOND +
    (input.cleared ? CLEAR_BONUS : 0);
  return Math.min(MAX_SCORE, score);
}

export function shanghaiDateKey(now = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

function emptyDaily(now = Date.now()) {
  return {
    period_date: shanghaiDateKey(now),
    participated: false,
    completed_runs: 0,
    play_seconds: 0,
    primary_progress: 0,
  };
}

export function createEmptyProgress(now = Date.now()): GameSaveData {
  return {
    state: { completed_runs: 0, total_stars: 0 },
    leaderboard: { eligible: true, value: 0, secondary_value: 0, achieved_at: "" },
    stats: { finished_run_count: 0, finished_duration_ms: 0 },
    last_run: {
      completed: false,
      value: 0,
      secondary_value: 0,
      achieved_at: "",
    },
    daily: emptyDaily(now),
  };
}

function nonNegativeInt(value: number): number {
  const number = Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0, Math.min(MAX_SCORE, number));
}

/**
 * Applies a finished adventure (cleared or game over) to the save snapshot.
 *
 * - leaderboard.value: best single-run score (integer, descending rank).
 * - leaderboard.secondary_value: duration of that best run in ms (ascending
 *   tie-break). A run replaces the best when it scores higher, or ties the
 *   score with a strictly shorter duration.
 * - state.completed_runs: number of cleared adventures.
 * - state.total_stars: lifetime coins collected (schema keeps the field name).
 * - last_run: always records the most recent settled run.
 * - daily.primary_progress: coins collected today (Asia/Shanghai).
 */
export function applyFinishedRun(
  current: GameSaveData,
  result: FinishedRunResult,
  now = Date.now(),
): GameSaveData {
  const score = nonNegativeInt(result.score);
  const duration = nonNegativeInt(result.durationMS);
  const coins = nonNegativeInt(result.coins);
  const cleared = Boolean(result.cleared);
  const completedAt = new Date(now).toISOString();
  const beatsBest =
    score > current.leaderboard.value ||
    (score === current.leaderboard.value &&
      score > 0 &&
      duration < current.leaderboard.secondary_value);
  const daily =
    current.daily.period_date === shanghaiDateKey(now)
      ? current.daily
      : emptyDaily(now);
  return {
    state: {
      completed_runs: current.state.completed_runs + (cleared ? 1 : 0),
      total_stars: current.state.total_stars + coins,
    },
    leaderboard: {
      eligible: true,
      value: beatsBest ? score : current.leaderboard.value,
      secondary_value: beatsBest
        ? duration
        : current.leaderboard.secondary_value,
      achieved_at: beatsBest
        ? completedAt
        : current.leaderboard.achieved_at,
    },
    stats: {
      finished_run_count: current.stats.finished_run_count + 1,
      finished_duration_ms: current.stats.finished_duration_ms + duration,
    },
    last_run: {
      completed: cleared,
      value: score,
      secondary_value: duration,
      achieved_at: completedAt,
    },
    daily: {
      period_date: daily.period_date,
      participated: true,
      completed_runs: daily.completed_runs + 1,
      play_seconds: daily.play_seconds + Math.ceil(duration / 1000),
      primary_progress: daily.primary_progress + coins,
    },
  };
}

export function averageRunSeconds(data: GameSaveData): number | null {
  if (data.stats.finished_run_count === 0) return null;
  return data.stats.finished_duration_ms / data.stats.finished_run_count / 1000;
}
