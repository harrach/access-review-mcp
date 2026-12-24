/** An error whose message is written by us and is safe and useful to show to the person who asked. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}
