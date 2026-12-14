import { showHUD } from "@raycast/api";
import { formatTrack, getStatus } from "./deezer";
import { showFailure } from "./feedback";

export default async function Command() {
  try {
    const status = await getStatus();
    const track = formatTrack(status.track);
    if (!status.enabled) {
      await showHUD("Faça login no Deezer");
    } else if (!track) {
      await showHUD("Nada carregado no Deezer");
    } else {
      await showHUD(`${status.playing ? "▶︎" : "⏸"}  ${track}`);
    }
  } catch (error) {
    await showFailure(error);
  }
}
