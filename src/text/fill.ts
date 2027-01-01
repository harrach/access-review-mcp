/** The names between braces in a text: "from" and "to" for "changes from {from} to {to}". */
type Placeholder<Text extends string> = Text extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholder<Rest>
  : never;

/**
 * Put values into a text. The compiler reports a placeholder without a value. The values are
 * inserted in one pass, so a value that contains a placeholder itself stays as it is.
 */
export function fill<Text extends string>(
  text: Text,
  values: Readonly<Record<Placeholder<Text>, string>> & Readonly<Record<string, string>>,
): string {
  const valueByName = new Map(Object.entries<string>(values));
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => valueByName.get(name) ?? placeholder);
}
