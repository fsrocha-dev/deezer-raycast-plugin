import { Action, ActionPanel, Detail } from "@raycast/api";
import { useEffect, useState } from "react";
import { formatTrack, parseFields, parseStatus, runDeezer, toDeezerError } from "./deezer";

function render(output: string): string {
  const fields = parseFields(output);
  const status = parseStatus(output);
  return [
    "# Deezer Diagnostics",
    "",
    `- **Menu found:** ${fields.menuTitle}`,
    `- **Items:** ${fields.items}`,
    `- **State:** ${status.playing ? "playing" : "paused"}${status.enabled ? "" : " (not logged in)"}`,
    `- **Track:** ${formatTrack(status.track) ?? "not detected"}`,
    `- **Shuffle:** ${fields.shuffleItems} → checked: ${fields.shuffle}`,
    `- **Repeat:** ${fields.repeatItems} → checked: ${fields.repeat}`,
    "",
    "## Raw Output",
    "",
    "```",
    output,
    "```",
  ].join("\n");
}

export default function Diagnose() {
  const [markdown, setMarkdown] = useState<string>();

  useEffect(() => {
    runDeezer("diagnose")
      .then((output) => setMarkdown(render(output)))
      .catch((failure) => {
        const error = toDeezerError(failure);
        setMarkdown(`# Deezer Diagnostics\n\n**${error.message}** (\`${error.code}\`)\n\n\`\`\`\n${error.details}\n\`\`\``);
      });
  }, []);

  return (
    <Detail
      isLoading={!markdown}
      markdown={markdown ?? ""}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Diagnostics" content={markdown ?? ""} />
        </ActionPanel>
      }
    />
  );
}
