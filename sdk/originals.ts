// Copy into a trusted game's backend. Never import this module into a browser bundle.
export interface GameResult {
  eventId: string;
  result: "win" | "loss" | "draw" | "played";
  playedAt: number;
}
export function createOriginalClient(game: "buzzengan" | "xno", token: string, origin = "https://ngg.gg") {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)))
  )
    throw Error("Use a secure NGG origin.");
  if (!/^[-_a-zA-Z0-9]{32,128}$/.test(token)) throw Error("Missing game server token.");
  async function send<T>(route: string, payload: object): Promise<T> {
    const res = await fetch(origin + "/api/arcade/originals/server/" + game + "/" + route, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok)
      throw Object.assign(Error("NGG " + route + " returned " + res.status), { status: res.status });
    return (await res.json()) as T;
  }
  return {
    async pair(code: string) {
      return (await send<{ link: string }>("pair", { code })).link;
    },
    async report(link: string, event: GameResult) {
      await send("result", { link, eventId: event.eventId, result: event.result, playedAt: event.playedAt });
    },
  };
}
