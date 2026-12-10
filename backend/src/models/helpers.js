export function sqlInList(values) {
  return values.map((v) => `'${v}'`).join(', ');
}
