import { Action, ActionPanel, Detail } from "@raycast/api";
import { useEffect, useState } from "react";
import { formatTrack, parseFields, parseStatus, runDeezer, toDeezerError } from "./deezer";

function render(output: string): string {
  const fields = parseFields(output);
  const status = parseStatus(output);
  return [
    "# Diagnóstico do Deezer",
    "",
    `- **Menu encontrado:** ${fields.menuTitle}`,
    `- **Itens:** ${fields.items}`,
    `- **Estado:** ${status.playing ? "tocando" : "pausado"}${status.enabled ? "" : " (sem login)"}`,
    `- **Faixa:** ${formatTrack(status.track) ?? "não detectada"}`,
    `- **Aleatório:** ${fields.shuffleItems} → marcado: ${fields.shuffle}`,
    `- **Repetir:** ${fields.repeatItems} → marcado: ${fields.repeat}`,
    "",
    "## Saída bruta",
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
        setMarkdown(`# Diagnóstico do Deezer\n\n**${error.message}** (\`${error.code}\`)\n\n\`\`\`\n${error.details}\n\`\`\``);
      });
  }, []);

  return (
    <Detail
      isLoading={!markdown}
      markdown={markdown ?? ""}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copiar Diagnóstico" content={markdown ?? ""} />
        </ActionPanel>
      }
    />
  );
}
