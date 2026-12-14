import { perform, volumeSteps } from "./feedback";

export default async function Command() {
  await perform("volumeup", () => "🔊  Volume +", { steps: volumeSteps() });
}
