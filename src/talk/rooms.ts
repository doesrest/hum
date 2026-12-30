import { newId } from "../platform/crypto";
import { Problem } from "../platform/fields";
import type { Space } from "../platform/space";
import type { Member, Message, Room } from "./types";

const LOOKS = 8;
const LOOK_AGAIN = 1000;
const MAX_UNREAD = 100;

export const PERSON = "person";

export const isPerson = (name: string | null | undefined) => name?.toLowerCase() === PERSON;

export const showRoom = ({ id, name, about, spoken_at }: Room) => ({ id, name, about, lastMessageAt: spoken_at });

export const showMessage = ({ id, author, kind, text, recipient, created_at }: Message) => ({ id, author, kind, text, to: recipient, createdAt: created_at });

export const listRooms = ({ store, workspace }: Space) => store.all<Room>("SELECT * FROM rooms WHERE workspace = ? ORDER BY spoken_at DESC LIMIT 200", workspace);

export async function findRoom({ store, workspace }: Space, nameOrId: string): Promise<Room> {
  const room = await store.first<Room>("SELECT * FROM rooms WHERE workspace = ? AND (id = ? OR name = ?)", workspace, nameOrId, nameOrId);
  if (!room) throw new Problem(404, "This room doesn’t exist. Call open_room first.", "room");
  return room;
}

export async function openRoom(space: Space, name: string, about?: string): Promise<Room> {
  const now = Date.now();
  await space.store.run(
    "INSERT INTO rooms (id, workspace, name, about, created_at, spoken_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (workspace, name) DO UPDATE SET about = coalesce(excluded.about, about)",
    newId("room"), space.workspace, name, about ?? null, now, now,
  );
  return findRoom(space, name);
}

export async function removeRoom(space: Space, id: string) {
  await findRoom(space, id);
  await space.store.run("DELETE FROM rooms WHERE id = ? AND workspace = ?", id, space.workspace);
}

export async function enter({ store }: Space, room: Room, name: string): Promise<Member> {
  const now = Date.now();
  await store.run(
    "INSERT INTO members (room_id, name, look, seen_at) SELECT ?, ?, (SELECT count(*) FROM members WHERE room_id = ?) % ?, ? WHERE true ON CONFLICT DO UPDATE SET seen_at = excluded.seen_at",
    room.id, name, room.id, LOOKS, now,
  );
  return (await store.first<Member>("SELECT * FROM members WHERE room_id = ? AND name = ?", room.id, name))!;
}

export const listMembers = ({ store }: Space, room: Room) => store.all<Member>("SELECT * FROM members WHERE room_id = ? ORDER BY seen_at DESC LIMIT 50", room.id);

interface NewMessage {
  author: string;
  text: string;
  recipient?: string;
  kind?: Message["kind"];
}

export async function say(space: Space, room: Room, { author, text, recipient, kind = "text" }: NewMessage): Promise<Message> {
  await space.spend(space.workspace, "messages", 1);
  await enter(space, room, author);
  const now = Date.now();
  const message = (await space.store.first<Message>(
    "INSERT INTO messages (workspace, room_id, author, kind, text, recipient, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *",
    space.workspace, room.id, author, kind, text, recipient ?? null, now,
  ))!;
  await space.store.run("UPDATE rooms SET spoken_at = ? WHERE id = ?", now, room.id);
  await space.tell(space.workspace, {
    type: `message.${kind}`,
    title: `${author} in ${room.name}`,
    detail: text,
    path: `/rooms/${room.id}`,
    needsPerson: kind === "text" && isPerson(recipient),
    subject: room.id,
  });
  return message;
}

export const latestMessages = async ({ store }: Space, room: Room, limit = 100) =>
  (await store.all<Message>("SELECT * FROM messages WHERE room_id = ? ORDER BY id DESC LIMIT ?", room.id, limit)).reverse();

const pause = (duration: number) => new Promise((resolve) => setTimeout(resolve, duration));

export async function listen(space: Space, room: Room, reader: string, { after, wait = 0 }: { after?: number; wait?: number }): Promise<Message[]> {
  const member = await enter(space, room, reader);
  const from = after ?? member.read_to;
  const deadline = Date.now() + wait * 1000;
  const read = () => space.store.all<Message>("SELECT * FROM messages WHERE room_id = ? AND id > ? AND author <> ? COLLATE NOCASE ORDER BY id LIMIT ?", room.id, from, reader, MAX_UNREAD);
  let messages = await read();
  while (!messages.length && Date.now() < deadline) {
    await pause(LOOK_AGAIN);
    messages = await read();
  }
  const last = messages.at(-1);
  if (last) await space.store.run("UPDATE members SET read_to = max(read_to, ?) WHERE room_id = ? AND name = ?", last.id, room.id, reader);
  return messages;
}
