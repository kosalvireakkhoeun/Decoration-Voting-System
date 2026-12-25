// Anchor server time to a monotonic clock, unaffected by local wall-clock changes.
export const clockOffset = serverTime => Date.parse(serverTime) - performance.now();
export const secondsLeft = (deadline, offset, tick = performance.now()) => Math.max(0, Math.ceil((Date.parse(deadline) - (tick + offset)) / 1000));
export const formatTime = seconds => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
