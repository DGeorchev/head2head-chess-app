export function copyToClipboard(text) {
  navigator.clipboard?.writeText(text).catch(() => {});
}

export function secondsLeft(deadline, now) {
  if (!deadline) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
