function normalizeKeyToken(e: KeyboardEvent): string {
  let keyName = e.key;
  if (keyName === " ") {
    keyName = "Space";
  } else if (keyName === "`" || keyName === "~") {
    keyName = "Backquote";
  } else if (keyName.length === 1) {
    keyName = keyName.toUpperCase();
  }
  return keyName;
}

/**
 * Converts a browser KeyboardEvent into our normalized combo string (e.g. "Alt+Space"),
 * returning "cancel" for bare Escape or null for modifier-only key presses.
 */
export function keyboardEventToCombo(e: KeyboardEvent): string | "cancel" | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) {
    return null;
  }

  if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
    return "cancel";
  }

  const parts: string[] = [];
  if (e.metaKey) parts.push("Win");
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.shiftKey) parts.push("Shift");
  if (e.altKey) parts.push("Alt");

  parts.push(normalizeKeyToken(e));
  return parts.join("+");
}

/**
 * Converts a single non-modifier keypress into a key token for hold-to-open triggers.
 */
export function keyboardEventToSingleKey(e: KeyboardEvent): string | "cancel" | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) {
    return null;
  }
  if (e.key === "Escape") {
    return "cancel";
  }
  return normalizeKeyToken(e);
}
