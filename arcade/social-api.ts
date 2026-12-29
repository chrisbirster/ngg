import { player, post, identityHeaders } from "./account";
export type Person = { handle: string; avatar: number; online: number };
export type ForumPost = Person & {
  id: string;
  body: string;
  title: string;
  created: number;
  locked: number;
  replies: number;
  category: string;
  room?: string;
  cursor: number;
};
export type Self = {
  me: null | {
    handle: string;
    avatar: number;
    visible: number;
    suspended: number;
    show_presence: number;
    guestbook: number;
  };
  moderator: boolean;
  blocked: { handle: string }[];
  unread: number;
  top: Person[];
  notes: ForumPost[];
};
export type FeaturedWork = { id: string; title: string; slot: "backdrop" | "song"; selected?: number };
export type PublicPage = Person & {
  features: FeaturedWork[];
  display?: string;
  bio?: string;
  theme?: number;
  accent?: string;
  sku?: string;
  favorites?: string[];
  top: Person[];
  notes: ForumPost[];
  guestbook: number;
  followers: number;
  following: number;
  relation: "friend" | "received" | "sent" | null;
};
export type Directory = {
  list: Person[];
  friends: Person[];
  pending: (Person & { outgoing: number })[];
  following: Person[];
};
export type Notice = Person & { id: number; event: string; reference: string; seen: number; created: number };
export type Report = {
  id: number;
  reason: string;
  handle: string;
  post?: string;
  body?: string;
  title?: string;
  display?: string;
  bio?: string;
  kind: string;
  suspended: number;
};
export const avatars = ["👑", "☄️", "🐱", "🏆", "🪐", "🌴"];
export const badge = (sku?: string) =>
  avatars[["crown", "comet", "bongo", "trophy", "planet", "palm"].indexOf(sku || "")] || "";
export const when = (n: number) =>
  new Date(n * 1000).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
export const urlFor = (p: Pick<Person, "handle">) => "/u/" + encodeURIComponent(p.handle);
export async function get<T>(path: string): Promise<T> {
  const r = await fetch("/api/arcade/" + path, {
    headers: identityHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(12000)
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Can’t load the community right now.");
  return data;
}
export function startPresence() {
  if (!player?.email) return;
  const beat = () => {
    if (!document.hidden) void post("social/presence").catch(() => {});
  };
  beat();
  window.setInterval(beat, 60000);
}
