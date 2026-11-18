/** UTF-16 code-unit order: the order of a plain sort() of strings, stated explicitly. */
const byCodeUnits = (a: string, b: string): number => Number(a > b) - Number(a < b);

/** The strings in UTF-16 code-unit order, as a new array. */
export const sortedText = (values: Iterable<string>): string[] => [...values].sort(byCodeUnits);
