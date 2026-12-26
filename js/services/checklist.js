// Checklisten in Notizen: Zeilen mit „- [ ]“. Alle Funktionen geben { text, pos } zurück (pos = neue Schreibmarke)
const MARK = /^(\s*(?:[-*]\s*)?)\[[ xX]\]\s?/;
const lineAt = (text, pos) => { const from = text.lastIndexOf('\n', pos - 1) + 1, end = text.indexOf('\n', pos); return [from, end < 0 ? text.length : end]; };

// Enter in einer Checkliste: neue Zeile zum Abhaken, in einer leeren Zeile endet die Liste. null = normaler Umbruch
export function nextLine(text, pos) {
  const [from, end] = lineAt(text, pos), line = text.slice(from, end), m = line.match(MARK);
  if (!m || pos < from + m[0].length) return null;
  if (!line.slice(m[0].length).trim()) return { text: text.slice(0, from) + text.slice(end), pos: from };
  const add = `\n${m[1]}[ ] `;
  return { text: text.slice(0, pos) + add + text.slice(pos), pos: pos + add.length };
}
// Zeile an der Schreibmarke abhakbar machen oder zurück zu normalem Text
export function toggleCheck(text, pos) {
  const [from, end] = lineAt(text, pos), line = text.slice(from, end), m = line.match(MARK);
  if (m) return { text: text.slice(0, from) + line.slice(m[0].length) + text.slice(end), pos: Math.max(from, pos - m[0].length) };
  const old = line.match(/^\s*(?:[-*]\s+)?/)[0].length;
  return { text: `${text.slice(0, from)}- [ ] ${line.slice(old)}${text.slice(end)}`, pos: Math.max(from + 6, pos - old + 6) };
}
