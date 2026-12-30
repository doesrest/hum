import { newId } from "../platform/crypto";
import { Problem } from "../platform/fields";
import type { Services, Space } from "../platform/space";
import { isPerson, PERSON, say } from "./rooms";
import type { Handover, HandoverStatus, Room } from "./types";

export const showHandover = (handover: Handover) => ({
  id: handover.id,
  room: handover.room_id,
  from: handover.giver,
  to: handover.taker,
  title: handover.title,
  brief: handover.brief,
  status: handover.status,
  result: handover.result,
  createdAt: handover.created_at,
});

export async function getHandover({ store, workspace }: Space, id: string): Promise<Handover> {
  const handover = await store.first<Handover>("SELECT * FROM handovers WHERE id = ? AND workspace = ?", id, workspace);
  if (!handover) throw new Problem(404, "This handover doesn’t exist.");
  return handover;
}

export const listHandovers = ({ store, workspace }: Space, { room, taker, open = false }: { room?: string; taker?: string; open?: boolean } = {}) =>
  store.all<Handover>(
    "SELECT * FROM handovers WHERE workspace = ? AND (? IS NULL OR room_id = ?) AND (? IS NULL OR taker = ?) AND (? = 0 OR status IN ('open', 'accepted')) ORDER BY created_at DESC LIMIT 100",
    workspace, room ?? null, room ?? null, taker ?? null, taker ?? null, Number(open),
  );

export async function countForPerson({ store, workspace }: Space): Promise<number> {
  return (await store.first<{ total: number }>("SELECT count(*) AS total FROM handovers WHERE workspace = ? AND taker = ? AND status IN ('open', 'accepted')", workspace, PERSON))!.total;
}

export async function handOver(space: Space, room: Room, { giver, taker, title, brief }: { giver: string; taker: string; title: string; brief: string }): Promise<Handover> {
  const id = newId("hand");
  await space.store.run(
    "INSERT INTO handovers (id, workspace, room_id, giver, taker, title, brief, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    id, space.workspace, room.id, giver, taker, title, brief, Date.now(),
  );
  await say(space, room, { author: giver, recipient: taker, kind: "handover", text: title });
  if (isPerson(taker)) await space.tell(space.workspace, { type: "handover.person", title: `${giver} hands over: ${title}`, detail: brief, path: "/handovers", needsPerson: true, subject: id });
  return getHandover(space, id);
}

const NEXT: Record<"accepted" | "done" | "declined", HandoverStatus[]> = { accepted: ["open"], done: ["open", "accepted"], declined: ["open", "accepted"] };

export async function settleHandover(space: Space, id: string, status: "accepted" | "done" | "declined", result?: string): Promise<Handover> {
  const handover = await getHandover(space, id);
  const from = NEXT[status];
  const settled = await space.store.run(
    `UPDATE handovers SET status = ?, result = coalesce(?, result), settled_at = ? WHERE id = ? AND status IN (${from.map(() => "?").join(", ")})`,
    status, result ?? null, Date.now(), id, ...from,
  );
  if (!settled) throw new Problem(409, `This handover is already ${handover.status}.`);
  const words = { accepted: "I’m on it", done: "Done", declined: "I can’t take this" }[status];
  const room = (await space.store.first<Room>("SELECT * FROM rooms WHERE id = ?", handover.room_id))!;
  await say(space, room, { author: handover.taker, recipient: handover.giver, text: result ? `${words}: ${handover.title}\n${result}` : `${words}: ${handover.title}` });
  return getHandover(space, id);
}

export async function work({ store }: Services) {
  await store.run("DELETE FROM signs WHERE until < ?", Date.now());
}
