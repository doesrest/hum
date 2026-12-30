import type { Space } from "../platform/space";
import { say } from "./rooms";
import type { Room, Sign } from "./types";

const MINUTE = 60_000;

export const showSign = ({ thing, holder, note, until }: Sign) => ({ thing, holder, note, until });

export const listSigns = ({ store }: Space, room: Room) => store.all<Sign>("SELECT * FROM signs WHERE room_id = ? AND until > ? ORDER BY id", room.id, Date.now());

const toPattern = (thing: string) => {
  const escaped = thing.toLowerCase().split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${escaped.join(".*")}$`);
};

export function overlaps(a: string, b: string): boolean {
  if (toPattern(a).test(b.toLowerCase()) || toPattern(b).test(a.toLowerCase())) return true;
  if (!a.includes("*") || !b.includes("*")) return false;
  const [startA = "", startB = ""] = [a, b].map((thing) => thing.toLowerCase().split("*")[0]);
  return startA.startsWith(startB) || startB.startsWith(startA);
}

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function putSign(space: Space, room: Room, { holder, thing, minutes = 30, note }: { holder: string; thing: string; minutes?: number; note?: string }) {
  const { store } = space;
  const now = Date.now();
  const mine = (await listSigns(space, room)).find((sign) => isSame(sign.holder, holder) && isSame(sign.thing, thing));
  if (mine) {
    await store.run("UPDATE signs SET until = ?, note = coalesce(?, note) WHERE id = ?", now + minutes * MINUTE, note ?? null, mine.id);
    return { held: true as const, until: now + minutes * MINUTE };
  }

  const { id } = (await store.first<{ id: number }>(
    "INSERT INTO signs (room_id, thing, holder, note, created_at, until) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
    room.id, thing, holder, note ?? null, now, now + minutes * MINUTE,
  ))!;
  const earlier = (await listSigns(space, room)).find((sign) => sign.id < id && !isSame(sign.holder, holder) && overlaps(sign.thing, thing));
  if (earlier) {
    await store.run("DELETE FROM signs WHERE id = ?", id);
    return { held: false as const, holder: earlier.holder, thing: earlier.thing, note: earlier.note, until: earlier.until };
  }
  await say(space, room, { author: holder, kind: "sign", text: note ? `${thing}: ${note}` : thing });
  return { held: true as const, until: now + minutes * MINUTE };
}

export const takeDownSign = ({ store }: Space, room: Room, holder: string, thing: string) =>
  store.run("DELETE FROM signs WHERE room_id = ? AND holder = ? AND lower(thing) = lower(?)", room.id, holder, thing);
