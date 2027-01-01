/** API names are not case-sensitive, so everything is looked up in lower case. */
export const nameKey = (name: string): string => name.toLowerCase();

/**
 * In an org with a namespace, "Acme__Sales" and "Sales" are the same component. Use the short name,
 * so that a file, its copy and a group always agree. Names of other packages stay as they are.
 */
export function withoutNamespace(name: string, namespace: string | undefined): string {
  if (namespace === undefined) return name;
  const prefix = `${namespace}__`;
  return nameKey(name).startsWith(nameKey(prefix)) ? name.slice(prefix.length) : name;
}

/** "Contact" for the field "Contact.Birthdate". */
export function objectOfField(field: string): string {
  return field.split(".")[0] ?? field;
}
