/** Game events for platform analytics (Bridge analytics.send). A no-op until the platform sets the sender. */
type Data = Record<string, string | number | boolean>;
let sender: (event: string, data?: Data) => void = () => undefined;

export function setAnalyticsSender(fn: (event: string, data?: Data) => void) {
  sender = fn;
}

export function track(event: string, data?: Data) {
  try {
    sender(event, data);
  } catch {
    // analytics must never break the game
  }
}
