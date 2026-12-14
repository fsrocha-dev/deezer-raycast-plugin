import { perform, volumeSteps } from "./feedback";

export default async function Command() {
  await perform("volumedown", () => "🔉  Volume −", { steps: volumeSteps() });
}
