import { perform } from "./feedback";

export default async function Command() {
  await perform("shuffle", (fields) => (fields.shuffle === "true" ? "🔀  Shuffle on" : "➡️  Shuffle off"));
}
