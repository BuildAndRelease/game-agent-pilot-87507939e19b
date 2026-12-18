import { describe, expect, it } from "vitest";
import {
  CLEAR_BONUS,
  applyFinishedRun,
  averageRunSeconds,
  computeRunScore,
  createEmptyProgress,
  type FinishedRunResult,
} from "../src/game/domain/progress";

function run(partial: Partial<FinishedRunResult> = {}): FinishedRunResult {
  return {
    score: 0,
    durationMS: 0,
    coins: 0,
    cleared: false,
    lives: 0,
    ...partial,
  };
}

describe("run score", () => {
  it("adds coins x10, remaining time x5 and the clear bonus only when cleared", () => {
    expect(
      computeRunScore({ coins: 12, timeBonusSeconds: 100, cleared: true }),
    ).toBe(12 * 10 + 100 * 5 + CLEAR_BONUS);
    expect(
      computeRunScore({ coins: 12, timeBonusSeconds: 100, cleared: false }),
    ).toBe(12 * 10 + 100 * 5);
  });

  it("ignores negative or fractional inputs", () => {
    expect(
      computeRunScore({ coins: -5, timeBonusSeconds: -2, cleared: false }),
    ).toBe(0);
    expect(
      computeRunScore({ coins: 3.9, timeBonusSeconds: 10.2, cleared: false }),
    ).toBe(3 * 10 + 10 * 5);
  });
});

describe("progress rules", () => {
  it("records a cleared run: best score, tie-break duration, clears and coins", () => {
    const first = applyFinishedRun(
      createEmptyProgress(),
      run({ score: 860, durationMS: 12_500, coins: 18, cleared: true, lives: 2 }),
    );
    expect(first.leaderboard).toEqual({
      eligible: true,
      value: 860,
      secondary_value: 12_500,
      achieved_at: expect.any(String),
    });
    expect(first.state).toEqual({ completed_runs: 1, total_stars: 18 });
    expect(first.stats).toEqual({
      finished_run_count: 1,
      finished_duration_ms: 12_500,
    });
    expect(first.last_run).toEqual({
      completed: true,
      value: 860,
      secondary_value: 12_500,
      achieved_at: expect.any(String),
    });
  });

  it("keeps the best score and replaces it only on a higher score or equal score with shorter time", () => {
    const start = createEmptyProgress(Date.parse("2026-12-09T01:00:00Z"));
    const best = applyFinishedRun(
      start,
      run({ score: 900, durationMS: 40_000, coins: 20, cleared: true, lives: 1 }),
      Date.parse("2026-12-09T01:00:00Z"),
    );
    const worse = applyFinishedRun(
      best,
      run({ score: 700, durationMS: 10_000, coins: 10, cleared: false, lives: 0 }),
      Date.parse("2026-12-09T02:00:00Z"),
    );
    expect(worse.leaderboard.value).toBe(900);
    expect(worse.leaderboard.secondary_value).toBe(40_000);
    expect(worse.last_run).toEqual({
      completed: false,
      value: 700,
      secondary_value: 10_000,
      achieved_at: "2026-12-09T02:00:00.000Z",
    });
    const slowerTie = applyFinishedRun(
      worse,
      run({ score: 900, durationMS: 45_000, coins: 30, cleared: true, lives: 1 }),
      Date.parse("2026-12-09T03:00:00Z"),
    );
    expect(slowerTie.leaderboard.secondary_value).toBe(40_000);
    const fasterTie = applyFinishedRun(
      slowerTie,
      run({ score: 900, durationMS: 30_000, coins: 30, cleared: true, lives: 1 }),
      Date.parse("2026-12-09T04:00:00Z"),
    );
    expect(fasterTie.leaderboard.value).toBe(900);
    expect(fasterTie.leaderboard.secondary_value).toBe(30_000);
    expect(fasterTie.leaderboard.achieved_at).toBe("2026-12-09T04:00:00.000Z");
  });

  it("counts only cleared runs as completions but banks coins from every run", () => {
    const failed = applyFinishedRun(
      createEmptyProgress(),
      run({ score: 120, durationMS: 9_000, coins: 12, cleared: false, lives: 0 }),
    );
    expect(failed.state).toEqual({ completed_runs: 0, total_stars: 12 });
    expect(failed.stats.finished_run_count).toBe(1);
    expect(failed.leaderboard.value).toBe(120);
    const cleared = applyFinishedRun(
      failed,
      run({ score: 1200, durationMS: 31_000, coins: 25, cleared: true, lives: 2 }),
    );
    expect(cleared.state).toEqual({ completed_runs: 1, total_stars: 37 });
    expect(cleared.leaderboard.value).toBe(1200);
    expect(cleared.leaderboard.secondary_value).toBe(31_000);
    expect(averageRunSeconds(cleared)).toBe(20);
  });

  it("tracks daily activity in Asia/Shanghai and resets on the next Shanghai day", () => {
    const first = applyFinishedRun(
      createEmptyProgress(Date.parse("2026-12-08T01:00:00Z")),
      run({ score: 500, durationMS: 12_500, coins: 15, cleared: true, lives: 3 }),
      Date.parse("2026-12-08T01:00:00Z"),
    );
    expect(first.daily).toEqual({
      period_date: "2026-12-08",
      participated: true,
      completed_runs: 1,
      play_seconds: 13,
      primary_progress: 15,
    });
    const nextDay = applyFinishedRun(
      first,
      run({ score: 90, durationMS: 4_000, coins: 9, cleared: false, lives: 0 }),
      Date.parse("2026-12-09T01:00:00Z"),
    );
    expect(nextDay.daily).toEqual({
      period_date: "2026-12-09",
      participated: true,
      completed_runs: 1,
      play_seconds: 4,
      primary_progress: 9,
    });
  });

  it("clamps malformed numbers and never mutates the previous snapshot", () => {
    const current = createEmptyProgress();
    const next = applyFinishedRun(current, {
      score: Number.NaN,
      durationMS: -50,
      coins: Number.POSITIVE_INFINITY,
      cleared: true,
      lives: 0,
    });
    expect(current.state.completed_runs).toBe(0);
    expect(next.state).toEqual({ completed_runs: 1, total_stars: 0 });
    expect(next.leaderboard.value).toBe(0);
    expect(next.leaderboard.secondary_value).toBe(0);
    expect(Number.isInteger(next.daily.play_seconds)).toBe(true);
    expect(next.daily.play_seconds).toBe(0);
  });

  it("keeps leaderboard values inside the schema integer range", () => {
    const next = applyFinishedRun(
      createEmptyProgress(),
      run({ score: 5_000_000, durationMS: 1000, coins: 10, cleared: true, lives: 3 }),
    );
    expect(next.leaderboard.value).toBe(1_000_000);
    expect(Number.isInteger(next.leaderboard.value)).toBe(true);
  });
});
