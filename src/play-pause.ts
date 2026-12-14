import { setPlayback } from "./feedback";

export default async function Command() {
  await setPlayback("toggle");
}
