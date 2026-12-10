export const DEFAULT_HINT_CHARSET = "sadfjklewcmpgh";

/**
 * Generates `count` unique, prefix-free hint codes from `charset`.
 * Because every returned code is a leaf of a k-ary prefix tree,
 * no code is ever a prefix of another — enabling instant activation
 * as soon as the final character is typed.
 */
export function generateHintCodes(
  count: number,
  charset: string = DEFAULT_HINT_CHARSET,
): string[] {
  if (count <= 0) return [];

  const chars = [...new Set(charset.toLowerCase())];
  if (chars.length < 2) {
    throw new Error("Hint charset must contain at least 2 unique characters.");
  }

  if (count === 1) return [chars[0]];

  const queue: string[] = [""];
  let head = 0;

  while (queue.length - head < count) {
    const prefix = queue[head++];
    for (let i = 0; i < chars.length; i++) {
      queue.push(prefix + chars[i]);
    }
  }

  return queue.slice(head, head + count);
}
