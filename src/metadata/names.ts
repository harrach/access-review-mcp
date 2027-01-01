/** API names are not case-sensitive, so everything is looked up in lower case. */
export const nameKey = (name: string): string => name.toLowerCase();

/** "Contact" for the field "Contact.Birthdate". */
export function objectOfField(field: string): string {
  return field.split(".")[0] ?? field;
}
