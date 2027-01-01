/** An error whose message is written by us and is safe and useful to show to the person who asked. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

/** A file that could not be checked. The message is ours and never contains text from the file. */
export class FileProblem extends Error {
  constructor(
    readonly reason: string,
    readonly line: number | null = null,
  ) {
    super(reason);
    this.name = "FileProblem";
  }
}
