import { getPreferenceValues, Icon, MenuBarExtra } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  PlayerAction,
  DeezerAction,
  DeezerError,
  DeezerStatus,
  formatTrack,
  getStatus,
  openDeezer,
  openSettingsFor,
  REPEAT_LABELS,
  RepeatMode,
  runPlayer,
  runDeezer,
  sleep,
  toDeezerError,
} from "./deezer";
import { showFailure, volumeSteps } from "./feedback";

interface MenuBarPreferences {
  showTitle?: boolean;
  maxTitleLength?: string;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text;
}

export default function MenuBarPlayer() {
  const preferences = getPreferenceValues<MenuBarPreferences>();
  const [status, setStatus] = useState<DeezerStatus>();
  const [error, setError] = useState<DeezerError>();
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getStatus());
      setError(undefined);
    } catch (failure) {
      setStatus(undefined);
      setError(toDeezerError(failure));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = (action: DeezerAction | PlayerAction, steps?: number) => async () => {
    const isPlayer = action === "playpause" || action === "next" || action === "previous";
    try {
      if (isPlayer) await runPlayer(action);
      else await runDeezer(action, steps);
    } catch (failure) {
      await showFailure(failure);
    }
    // O menu do Deezer leva até ~3 s para mostrar que tocou/pausou; a faixa nova
    // aparece no título da janela mais rápido.
    await sleep(action === "playpause" ? 2_500 : isPlayer ? 1_500 : 300);
    await refresh();
  };

  const trackText = formatTrack(status?.track);
  const maxLength = Number(preferences.maxTitleLength) || 30;
  const title = preferences.showTitle !== false && trackText ? truncate(trackText, maxLength) : undefined;
  const icon = status ? (status.playing ? Icon.Play : Icon.Pause) : Icon.Music;

  return (
    <MenuBarExtra icon={icon} title={title} tooltip={trackText ?? "Deezer"} isLoading={isLoading}>
      {error ? (
        <ErrorSection error={error} />
      ) : status && !status.enabled ? (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title="Faça login no Deezer" icon={Icon.Person} onAction={openDeezer} />
        </MenuBarExtra.Section>
      ) : status ? (
        <>
          <MenuBarExtra.Section title={status.playing ? "Tocando agora" : "Pausado"}>
            <MenuBarExtra.Item
              title={status.track?.title ?? "Nada carregado"}
              subtitle={status.track?.artist}
              icon={Icon.Music}
              onAction={openDeezer}
            />
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title={status.playing ? "Pausar" : "Tocar"}
              icon={status.playing ? Icon.Pause : Icon.Play}
              onAction={run("playpause")}
            />
            <MenuBarExtra.Item
              title="Próxima"
              icon={Icon.Forward}
              onAction={status.canNext ? run("next") : undefined}
            />
            <MenuBarExtra.Item
              title="Anterior"
              icon={Icon.Rewind}
              onAction={status.canPrev ? run("previous") : undefined}
            />
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title={status.shuffle ? "Aleatório: ligado" : "Aleatório: desligado"}
              icon={Icon.Shuffle}
              onAction={status.canShuffle ? run("shuffle") : undefined}
            />
            <MenuBarExtra.Submenu
              title={`Repetir: ${status.repeat ? REPEAT_LABELS[status.repeat] : "?"}`}
              icon={Icon.Repeat}
            >
              {(["off", "all", "one"] as RepeatMode[]).map((mode) => (
                <MenuBarExtra.Item
                  key={mode}
                  title={`${status.repeat === mode ? "✓ " : ""}${REPEAT_LABELS[mode]}`}
                  onAction={status.canRepeat ? run(`repeat-${mode}`) : undefined}
                />
              ))}
            </MenuBarExtra.Submenu>
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item title="Aumentar volume" icon={Icon.SpeakerUp} onAction={run("volumeup", volumeSteps())} />
            <MenuBarExtra.Item
              title="Diminuir volume"
              icon={Icon.SpeakerDown}
              onAction={run("volumedown", volumeSteps())}
            />
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item title="Abrir o Deezer" icon={Icon.AppWindow} onAction={openDeezer} />
          </MenuBarExtra.Section>
        </>
      ) : null}
    </MenuBarExtra>
  );
}

function ErrorSection({ error }: { error: DeezerError }) {
  return (
    <MenuBarExtra.Section>
      <MenuBarExtra.Item title={error.message} icon={Icon.Warning} />
      {error.code === "NOT_RUNNING" && (
        <MenuBarExtra.Item title="Abrir o Deezer" icon={Icon.AppWindow} onAction={openDeezer} />
      )}
      {(error.code === "NO_ACCESSIBILITY" || error.code === "NO_AUTOMATION") && (
        <MenuBarExtra.Item title="Abrir Ajustes do Sistema" icon={Icon.Gear} onAction={() => openSettingsFor(error)} />
      )}
    </MenuBarExtra.Section>
  );
}
