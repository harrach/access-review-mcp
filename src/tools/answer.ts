import { UserError } from "../source/errors.js";

interface ToolAnswer {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: true;
}

/** All tools only read. */
export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/**
 * Do the work of a tool and put its output in an answer. Without a text of its own, the text is the
 * output as JSON.
 */
export async function answer(
  work: () => Promise<{ output: Record<string, unknown>; text?: string }>,
): Promise<ToolAnswer> {
  try {
    const { output, text = JSON.stringify(output) } = await work();
    return { content: [{ type: "text", text }], structuredContent: output };
  } catch (error) {
    return { content: [{ type: "text", text: failureText(error) }], isError: true };
  }
}

/** Errors that we wrote are shown. All others can contain paths or file text, so they go to the log only. */
function failureText(error: unknown): string {
  if (error instanceof UserError) return error.message;
  console.error("Unexpected error:", error);
  return "The review failed because of an unexpected error. See the log of the server.";
}
