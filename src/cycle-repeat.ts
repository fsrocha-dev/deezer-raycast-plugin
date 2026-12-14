import { describeRepeat, perform } from "./feedback";

export default async function Command() {
  await perform("repeat", describeRepeat);
}
