// Prints the release report of the example. Start it with: npm run example

import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { createExampleRepository } from "./nonprofit.mjs";

const example = createExampleRepository();
const client = new Client({ name: "example", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("../dist/index.js", import.meta.url)), "--project", example.root],
    }),
  );
  const result = await client.callTool({
    name: "release_report",
    arguments: { base: "main", head: "feature/kitchen-team" },
  });
  const [first] = result.content;
  process.stdout.write(`${first?.type === "text" ? first.text : ""}\n`);
} finally {
  await client.close();
  example.remove();
}
