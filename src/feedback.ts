import { getPreferenceValues, showHUD } from "@raycast/api";
import {
  DeezerAction,
  formatTrack,
  getStatus,
  openDeezer,
  openSettingsFor,
  parseFields,
  REPEAT_LABELS,
  RepeatMode,
  runPlayer,
  runDeezer,
  sleep,
  toDeezerError,
} from "./deezer";

interface ExtensionPreferences {
  volumeSteps?: string;
  announceTrack?: boolean;
}

export function preferences(): ExtensionPreferences {
  return getPreferenceValues<ExtensionPreferences>();
}

export async function showFailure(error: unknown, options: { openIfClosed?: boolean } = {}) {
  const failure = toDeezerError(error);
  if (failure.code === "NOT_RUNNING" && options.openIfClosed) {
    await openDeezer();
    await showHUD("Opening Deezer…");
    return;
  }
  await openSettingsFor(failure);
  await showHUD(`⚠️ ${failure.message}`);
}

/** Runs a Deezer menu action and shows a HUD with the result. */
export async function perform(
  action: DeezerAction,
  describe: (fields: Record<string, string>) => string,
  options: { steps?: number } = {},
) {
  try {
    const output = await runDeezer(action, options.steps);
    await showHUD(describe(parseFields(output)));
  } catch (error) {
    await showFailure(error);
  }
}

/**
 * Play/Pause. Deezer takes a few seconds to show the new state in its menu,
 * so the HUD reports what will happen based on the state read beforehand.
 */
export async function setPlayback(mode: "toggle" | "play" | "pause") {
  try {
    const status = await getStatus();
    const willPlay = mode === "toggle" ? !status.playing : mode === "play";
    if (willPlay === status.playing) {
      await showHUD(status.playing ? "▶︎  Already playing" : "⏸  Already paused");
      return;
    }
    await runPlayer("playpause");
    await showHUD(willPlay ? "▶︎  Playing" : "⏸  Paused");
  } catch (error) {
    await showFailure(error, { openIfClosed: mode !== "pause" });
  }
}

/** Next/Previous: skips and shows the new track as soon as the window title changes. */
export async function skip(action: "next" | "previous") {
  const icon = action === "next" ? "⏭" : "⏮";
  const fallback = action === "next" ? "Next track" : "Previous track";
  try {
    const before = formatTrack((await getStatus()).track);
    await runPlayer(action);
    if (preferences().announceTrack === false) {
      await showHUD(`${icon}  ${fallback}`);
      return;
    }
    let track: string | undefined;
    const deadline = Date.now() + 3_000;
    while (Date.now() < deadline) {
      await sleep(300);
      track = await getStatus()
        .then((status) => formatTrack(status.track))
        .catch(() => undefined);
      if (track && track !== before) break;
    }
    await showHUD(`${icon}  ${track ?? fallback}`);
  } catch (error) {
    await showFailure(error);
  }
}

export function describeRepeat(fields: Record<string, string>): string {
  const mode = ({ "1": "off", "2": "all", "3": "one" } as Record<string, RepeatMode>)[fields.repeat];
  return `🔁  Repeat: ${mode ? REPEAT_LABELS[mode] : "?"}`;
}

export function volumeSteps(): number {
  const steps = Number(preferences().volumeSteps ?? "1");
  return Number.isFinite(steps) && steps > 0 ? steps : 1;
}
