import { showHUD } from "@raycast/api";
import { formatTrack, getStatus } from "./deezer";
import { showFailure } from "./feedback";

export default async function Command() {
  try {
    const status = await getStatus();
    const track = formatTrack(status.track);
    if (!status.enabled) {
      await showHUD("Log in to Deezer");
    } else if (!track) {
      await showHUD("Nothing loaded in Deezer");
    } else {
      await showHUD(`${status.playing ? "▶︎" : "⏸"}  ${track}`);
    }
  } catch (error) {
    await showFailure(error);
  }
}
