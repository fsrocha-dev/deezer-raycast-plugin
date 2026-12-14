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
    await showHUD("Abrindo o Deezer…");
    return;
  }
  await openSettingsFor(failure);
  await showHUD(`⚠️ ${failure.message}`);
}

/** Roda uma ação do menu do Deezer e mostra um HUD com o resultado. */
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
 * Tocar/Pausar. O Deezer leva alguns segundos para refletir o novo estado no
 * menu, então o HUD diz o que vai acontecer a partir do estado de antes.
 */
export async function setPlayback(mode: "toggle" | "play" | "pause") {
  try {
    const status = await getStatus();
    const willPlay = mode === "toggle" ? !status.playing : mode === "play";
    if (willPlay === status.playing) {
      await showHUD(status.playing ? "▶︎  Já está tocando" : "⏸  Já está pausado");
      return;
    }
    await runPlayer("playpause");
    await showHUD(willPlay ? "▶︎  Tocando" : "⏸  Pausado");
  } catch (error) {
    await showFailure(error, { openIfClosed: mode !== "pause" });
  }
}

/** Próxima/Anterior: pula e mostra a nova faixa assim que o título da janela mudar. */
export async function skip(action: "next" | "previous") {
  const icon = action === "next" ? "⏭" : "⏮";
  const fallback = action === "next" ? "Próxima faixa" : "Faixa anterior";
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
  return `🔁  Repetir: ${mode ? REPEAT_LABELS[mode] : "?"}`;
}

export function volumeSteps(): number {
  const steps = Number(preferences().volumeSteps ?? "1");
  return Number.isFinite(steps) && steps > 0 ? steps : 1;
}
