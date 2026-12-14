import { environment } from "@raycast/api";
import { execFile } from "child_process";
import fs from "fs";
import path from "path";

/**
 * O Deezer para Mac é um app Electron sem dicionário AppleScript. Mas ele tem
 * um menu "Reproduzir" com 9 itens fixos, que lemos e acionamos pelo System Events:
 *
 *   1 Tocar/Pausar (o rótulo muda para "Pausar" enquanto toca)
 *   2 Próxima          3 Anterior          4 —
 *   5 Aleatório ▸ [Ligado, Desligado]
 *   6 Repetir   ▸ [Desligado, Todas, Uma]
 *   7 —                8 Aumentar volume   9 Diminuir volume
 *
 * Os rótulos mudam com o idioma, então o menu é achado pela estrutura, não
 * pelo nome.
 *
 * Os itens 1-3 só obedecem a um clique de mouse (o Deezer descarta acionamentos
 * por Acessibilidade). Para eles usamos o utilitário assets/deezer-ctl (código
 * em helper/deezer-ctl.swift): ele liga por ~200 ms o depurador do processo
 * principal do Deezer, aciona o item como clique de mouse e desliga o depurador.
 * Nada aparece na tela.
 */

export const DEEZER_BUNDLE_ID = "com.deezer.deezer-desktop";

const SCRIPT = `
on run argv
	set cmd to "status"
	set stepCount to 1
	if (count of argv) > 0 then set cmd to item 1 of argv
	if (count of argv) > 1 then set stepCount to (item 2 of argv) as integer

	tell application "System Events"
		set candidates to (every process whose bundle identifier is "${DEEZER_BUNDLE_ID}")
		if (count of candidates) is 0 then error "NOT_RUNNING" number 1000
		set p to item 1 of candidates

		set menuIndex to my findPlayMenu(p)
		set m to menu 1 of menu bar item menuIndex of menu bar 1 of p
		set menuTitle to name of menu bar item menuIndex of menu bar 1 of p

		set playItem to menu item 1 of m
		set shuffleMenu to menu 1 of menu item 5 of m
		set repeatMenu to menu 1 of menu item 6 of m
		-- O menu e o item 1 usam o mesmo texto ("Reproduzir") quando está pausado.
		set isPlaying to ((name of playItem) is not menuTitle)

		if cmd is "status" or cmd is "diagnose" then
			set out to {}
			set end of out to "menuTitle=" & menuTitle
			set end of out to "playLabel=" & (name of playItem)
			set end of out to "enabled=" & ((enabled of playItem) as text)
			set end of out to "playing=" & (isPlaying as text)
			set end of out to "canNext=" & ((enabled of menu item 2 of m) as text)
			set end of out to "canPrev=" & ((enabled of menu item 3 of m) as text)
			set end of out to "canShuffle=" & ((enabled of menu item 5 of m) as text)
			set end of out to "canRepeat=" & ((enabled of menu item 6 of m) as text)
			set end of out to "shuffle=" & ((my markedIndex(shuffleMenu)) as text)
			set end of out to "repeat=" & ((my markedIndex(repeatMenu)) as text)
			set end of out to "tooltip=" & my trayAttribute(p, "AXHelp")
			set end of out to "windows=" & my windowTitles(p)
			if cmd is "diagnose" then
				set end of out to "trayTitle=" & my trayAttribute(p, "AXTitle")
				set end of out to "trayDescription=" & my trayAttribute(p, "AXDescription")
				set end of out to "items=" & my itemNames(m)
				set end of out to "shuffleItems=" & my itemNames(shuffleMenu)
				set end of out to "repeatItems=" & my itemNames(repeatMenu)
			end if
			return my joinList(out, linefeed)
		end if

		-- Tocar/Pausar, Próxima e Anterior ficam com o deezer-ctl (veja o topo).
		if cmd is "volumeup" or cmd is "volumedown" then
			if cmd is "volumeup" then
				set volumeItem to menu item 8 of m
			else
				set volumeItem to menu item 9 of m
			end if
			repeat stepCount times
				my pressItem(volumeItem)
				delay 0.05
			end repeat
		else if cmd is "shuffle" or cmd is "shuffle-on" or cmd is "shuffle-off" then
			if not (enabled of menu item 5 of m) then error "DISABLED" number 1002
			set isOn to ((my markedIndex(shuffleMenu)) is 1)
			if cmd is "shuffle" then
				set wantOn to not isOn
			else
				set wantOn to (cmd is "shuffle-on")
			end if
			if wantOn then
				click menu item 1 of shuffleMenu
			else
				click menu item 2 of shuffleMenu
			end if
			return "shuffle=" & (wantOn as text)
		else if cmd is "repeat" or cmd is "repeat-off" or cmd is "repeat-all" or cmd is "repeat-one" then
			if not (enabled of menu item 6 of m) then error "DISABLED" number 1002
			if cmd is "repeat" then
				set targetIndex to ((my markedIndex(repeatMenu)) mod 3) + 1
			else if cmd is "repeat-off" then
				set targetIndex to 1
			else if cmd is "repeat-all" then
				set targetIndex to 2
			else
				set targetIndex to 3
			end if
			click menu item targetIndex of repeatMenu
			return "repeat=" & (targetIndex as text)
		else
			error "UNKNOWN_ACTION" number 1003
		end if
	end tell
	return "ok"
end run

-- Hoje o menu fica na posição 5 (Apple, Deezer, Edit, View, Play...): tenta ela
-- primeiro e só varre o resto se o Deezer mudar a ordem.
on findPlayMenu(p)
	if my isPlayMenu(p, 5) then return 5
	tell application "System Events"
		set barCount to count of menu bar items of menu bar 1 of p
	end tell
	repeat with i from 2 to barCount
		if i is not 5 and my isPlayMenu(p, i) then return i
	end repeat
	error "MENU_NOT_FOUND" number 1001
end findPlayMenu

on isPlayMenu(p, i)
	tell application "System Events"
		try
			set candidate to menu 1 of menu bar item i of menu bar 1 of p
			if (count of menu items of candidate) is not 9 then return false
			return ((count of menu items of menu 1 of menu item 5 of candidate) is 2) and ((count of menu items of menu 1 of menu item 6 of candidate) is 3)
		end try
	end tell
	return false
end isPlayMenu

on pressItem(theItem)
	tell application "System Events"
		if not (enabled of theItem) then error "DISABLED" number 1002
		click theItem
	end tell
end pressItem

on markedIndex(theMenu)
	tell application "System Events"
		set itemCount to count of menu items of theMenu
		repeat with i from 1 to itemCount
			try
				set markChar to value of attribute "AXMenuItemMarkChar" of menu item i of theMenu
				if markChar is not missing value and markChar is not "" then return i
			end try
		end repeat
	end tell
	return 0
end markedIndex

on trayAttribute(p, attributeName)
	tell application "System Events"
		try
			set v to value of attribute attributeName of menu bar item 1 of menu bar 2 of p
			if v is not missing value then return v as text
		end try
	end tell
	return ""
end trayAttribute

on windowTitles(p)
	set titles to {}
	tell application "System Events"
		try
			repeat with i from 1 to (count of windows of p)
				set t to name of window i of p
				if t is not missing value then set end of titles to t
			end repeat
		end try
	end tell
	return my joinList(titles, " || ")
end windowTitles

on itemNames(theMenu)
	set names to {}
	tell application "System Events"
		repeat with i from 1 to (count of menu items of theMenu)
			set n to name of menu item i of theMenu
			if n is missing value then set n to "—"
			set end of names to n
		end repeat
	end tell
	return my joinList(names, " | ")
end itemNames

on joinList(theList, delim)
	set savedDelimiters to AppleScript's text item delimiters
	set AppleScript's text item delimiters to delim
	set joined to theList as text
	set AppleScript's text item delimiters to savedDelimiters
	return joined
end joinList
`;

/** Ações feitas pelo menu do app (AppleScript). */
export type DeezerAction =
  | "status"
  | "diagnose"
  | "volumeup"
  | "volumedown"
  | "shuffle"
  | "shuffle-on"
  | "shuffle-off"
  | "repeat"
  | "repeat-off"
  | "repeat-all"
  | "repeat-one";

export type RepeatMode = "off" | "all" | "one";

export interface Track {
  title: string;
  artist?: string;
}

export interface DeezerStatus {
  /** false quando não há usuário logado: o Deezer desabilita o menu inteiro. */
  enabled: boolean;
  playing: boolean;
  canNext: boolean;
  canPrev: boolean;
  canShuffle: boolean;
  canRepeat: boolean;
  shuffle: boolean;
  repeat?: RepeatMode;
  track?: Track;
}

/** Ações feitas pelo depurador do Deezer (assets/deezer-ctl). */
export type PlayerAction = "playpause" | "next" | "previous";

export type DeezerErrorCode =
  | "NOT_RUNNING"
  | "NO_ACCESSIBILITY"
  | "NO_AUTOMATION"
  | "MENU_NOT_FOUND"
  | "HELPER_MISSING"
  | "COMMAND_FAILED"
  | "PORT_BUSY"
  | "DEBUGGER_FAILED"
  | "DISABLED"
  | "TIMEOUT"
  | "UNKNOWN";

const ERROR_MESSAGES: Record<DeezerErrorCode, string> = {
  NOT_RUNNING: "O Deezer não está aberto",
  NO_ACCESSIBILITY: "Ative o Tinycast em Ajustes › Privacidade e Segurança › Acessibilidade",
  NO_AUTOMATION: "Permita o Tinycast controlar o System Events em Ajustes › Privacidade e Segurança › Automação",
  MENU_NOT_FOUND: "Não achei o menu Reproduzir do Deezer (o app mudou?)",
  HELPER_MISSING: "Utilitário deezer-ctl não encontrado (reinstale a extensão)",
  COMMAND_FAILED: "O Deezer não respondeu ao comando, tente de novo",
  PORT_BUSY: "Outro programa está usando a porta 9229, feche-o e tente de novo",
  DEBUGGER_FAILED: "O Deezer não ligou o modo de controle, tente de novo",
  DISABLED: "Ação indisponível agora no Deezer",
  TIMEOUT: "O Deezer demorou demais para responder",
  UNKNOWN: "Não consegui falar com o Deezer",
};

/** Códigos de saída do helper/deezer-ctl.swift. */
const CTL_EXIT_CODES: Record<number, DeezerErrorCode> = {
  10: "NOT_RUNNING",
  13: "MENU_NOT_FOUND",
  14: "DISABLED",
  15: "COMMAND_FAILED",
  16: "PORT_BUSY",
  17: "DEBUGGER_FAILED",
  18: "TIMEOUT",
};

export class DeezerError extends Error {
  constructor(
    public readonly code: DeezerErrorCode,
    public readonly details = "",
  ) {
    super(ERROR_MESSAGES[code]);
    this.name = "DeezerError";
  }
}

export function toDeezerError(error: unknown): DeezerError {
  if (error instanceof DeezerError) return error;
  return new DeezerError("UNKNOWN", error instanceof Error ? error.message : String(error));
}

function classify(stderr: string, fallback: string): DeezerError {
  const text = `${stderr}\n${fallback}`;
  const number = Number(text.match(/\((-?\d+)\)\s*$/m)?.[1]);
  if (number === 1000) return new DeezerError("NOT_RUNNING", text);
  if (number === 1001) return new DeezerError("MENU_NOT_FOUND", text);
  if (number === 1002) return new DeezerError("DISABLED", text);
  if (number === -1743) return new DeezerError("NO_AUTOMATION", text);
  if (number === -1719 || number === -25211 || /assistive access/i.test(text)) {
    return new DeezerError("NO_ACCESSIBILITY", text);
  }
  return new DeezerError("UNKNOWN", text.trim());
}

export function runDeezer(action: DeezerAction, steps = 1): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/osascript",
      ["-e", SCRIPT, action, String(steps)],
      { timeout: 10_000, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error) {
          const killed = (error as { killed?: boolean }).killed;
          reject(killed ? new DeezerError("TIMEOUT") : classify(String(stderr ?? ""), error.message));
          return;
        }
        resolve(String(stdout ?? "").trim());
      },
    );
  });
}

function ctlHelperPath(): string {
  const helper = path.join(environment.assetsPath, "deezer-ctl");
  if (!fs.existsSync(helper)) throw new DeezerError("HELPER_MISSING", helper);
  try {
    fs.accessSync(helper, fs.constants.X_OK);
  } catch {
    // Algumas cópias da pasta assets perdem a permissão de execução.
    fs.chmodSync(helper, 0o755);
  }
  return helper;
}

/** Tocar/Pausar, Próxima ou Anterior, sem nada aparecer na tela. */
export function runPlayer(action: PlayerAction): Promise<void> {
  return new Promise((resolve, reject) => {
    let helper: string;
    try {
      helper = ctlHelperPath();
    } catch (error) {
      reject(toDeezerError(error));
      return;
    }
    execFile(helper, [action], { timeout: 8_000, encoding: "utf8" }, (error, stdout) => {
      if (!error) {
        resolve();
        return;
      }
      const exitCode = Number((error as { code?: unknown }).code);
      const code = CTL_EXIT_CODES[exitCode] ?? ((error as { killed?: boolean }).killed ? "TIMEOUT" : "UNKNOWN");
      reject(new DeezerError(code, `${String(stdout ?? "").trim()} (saída ${exitCode})`));
    });
  });
}

export function parseFields(output: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of output.split(/\r?\n/)) {
    const index = line.indexOf("=");
    if (index > 0) fields[line.slice(0, index)] = line.slice(index + 1);
  }
  return fields;
}

const REPEAT_BY_INDEX: Record<string, RepeatMode | undefined> = { "1": "off", "2": "all", "3": "one" };

/** "título - artista": o artista vem depois do último " - " (títulos como "Song - Remastered" continuam inteiros). */
function splitTrack(text: string): Track {
  const split = text.lastIndexOf(" - ");
  return split > 0 ? { title: text.slice(0, split), artist: text.slice(split + 3) } : { title: text };
}

/**
 * A janela do Deezer se chama "título - artista - Deezer" quando há uma faixa
 * carregada. O tooltip da bandeja ("título - artista") fica como reserva, caso
 * o macOS passe a expô-lo.
 */
export function parseTrack(tooltip: string, windowTitles: string): Track | undefined {
  for (const raw of windowTitles.split(" || ")) {
    const match = raw.trim().match(/^(.*\S)\s+-\s+Deezer$/i);
    if (match) return splitTrack(match[1]);
  }
  const tip = tooltip.trim();
  if (tip && tip.toLowerCase() !== "deezer") return splitTrack(tip);
  return undefined;
}

export function parseStatus(output: string): DeezerStatus {
  const f = parseFields(output);
  return {
    enabled: f.enabled === "true",
    playing: f.playing === "true",
    canNext: f.canNext === "true",
    canPrev: f.canPrev === "true",
    canShuffle: f.canShuffle === "true",
    canRepeat: f.canRepeat === "true",
    shuffle: f.shuffle === "1",
    repeat: REPEAT_BY_INDEX[f.repeat],
    track: parseTrack(f.tooltip ?? "", f.windows ?? ""),
  };
}

export async function getStatus(): Promise<DeezerStatus> {
  return parseStatus(await runDeezer("status"));
}

export function formatTrack(track: Track | undefined): string | undefined {
  if (!track) return undefined;
  return track.artist ? `${track.title} — ${track.artist}` : track.title;
}

export const REPEAT_LABELS: Record<RepeatMode, string> = {
  off: "desligado",
  all: "todas",
  one: "uma",
};

export function openDeezer(): Promise<void> {
  return openTarget(["-b", DEEZER_BUNDLE_ID]);
}

const SETTINGS_URLS: Partial<Record<DeezerErrorCode, string>> = {
  NO_ACCESSIBILITY: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
  NO_AUTOMATION: "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation",
};

/** Abre o painel de Ajustes certo quando falta permissão. Retorna false se não for o caso. */
export async function openSettingsFor(error: DeezerError): Promise<boolean> {
  const url = SETTINGS_URLS[error.code];
  if (!url) return false;
  await openTarget([url]);
  return true;
}

function openTarget(args: string[]): Promise<void> {
  return new Promise((resolve) => {
    execFile("/usr/bin/open", args, () => resolve());
  });
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
