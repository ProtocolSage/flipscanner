/**
 * The top-level fields that have fully arrived in a JSON object still being
 * written, so a scan can name the item before the rest of the answer exists.
 */
export function completedFields(text: string): Record<string, unknown> {
  let depth = 0;
  let inString = false;
  let end = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    else if (c === ',' && depth === 1) end = i;
  }
  if (end < 0) return {};
  try {
    return JSON.parse(`${text.slice(0, end)}}`) as Record<string, unknown>;
  } catch {
    return {};
  }
}
