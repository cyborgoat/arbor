export function normalizeQuestion(text: string) {
  return text.trim().replace(/[?!.？！。]+$/u, "").trim().replace(/\s+/gu, " ").toLowerCase();
}
