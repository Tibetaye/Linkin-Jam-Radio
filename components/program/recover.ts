import { programProgress } from "@/app/(app)/program/actions";

type Res = { ok: true } | { ok: false; error: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Phones (Safari especially) can drop a request that runs for a minute or more, with
// "Load failed". The server usually keeps working, so instead of failing, watch the
// program until the step shows up as done (up to about 5 minutes).
export async function runStep<T extends Res>(
  date: string,
  step: () => Promise<T>,
  done: (p: Awaited<ReturnType<typeof programProgress>>, startedAt: number) => boolean,
  onWait?: () => void,
): Promise<T | { ok: false; error: string }> {
  const startedAt = Date.now() - 2000;
  try {
    return await step();
  } catch {
    onWait?.();
    for (let i = 0; i < 60; i++) {
      await sleep(5000);
      try {
        if (done(await programProgress(date), startedAt)) return { ok: true } as T;
      } catch {
        // still offline: keep waiting
      }
    }
    return {
      ok: false,
      error: "The connection was lost while the app was writing. Check your internet, keep this page open, and press the button again.",
    };
  }
}
