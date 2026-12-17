"use client";

let ctx: AudioContext | null = null;

/** Tiny WebAudio beeps for alerts and fills (no audio files needed). */
export function beep(kind: "alert" | "success" = "alert") {
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const tones = kind === "alert" ? [880, 1175, 880] : [660, 990];
    let t = ctx.currentTime;
    for (const f of tones) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.18);
      t += 0.17;
    }
  } catch {
    /* audio unavailable */
  }
}
