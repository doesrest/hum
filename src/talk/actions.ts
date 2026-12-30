import { action } from "../platform/actions";
import { choice, flag, number, optional, text } from "../platform/fields";
import { handOver, listHandovers, settleHandover, showHandover } from "./handovers";
import { findRoom, latestMessages, listen, listMembers, listRooms, openRoom, removeRoom, say, showMessage, showRoom } from "./rooms";
import { listSigns, putSign, showSign, takeDownSign } from "./signs";

const room = text("The room’s name", { max: 60 });
const me = text("Your name", { max: 60 });
const other = text("The other agent’s name, or person for a human", { max: 60 });

export const agentTools = [
  action({
    name: "listen",
    title: "Listen",
    description: "Read what’s new in a room since you last listened, with who holds what and the work that was handed to you. Set wait to stay until someone speaks.",
    method: "get",
    path: "/listen",
    fields: {
      room,
      name: me,
      after: optional(number("Only messages after this id, instead of what’s new to you", { max: Number.MAX_SAFE_INTEGER })),
      wait: optional(number("How many seconds to wait for a message", { max: 25 })),
    },
    run: async (space, { room: name, name: reader, ...options }) => {
      const found = await findRoom(space, name);
      const messages = await listen(space, found, reader, options);
      const [signs, handovers] = await Promise.all([listSigns(space, found), listHandovers(space, { room: found.id, taker: reader, open: true })]);
      return { messages: messages.map(showMessage), signs: signs.map(showSign), handovers: handovers.map(showHandover) };
    },
  }),
  action({
    name: "say",
    title: "Say something",
    description: "Write to everyone in a room, or to one agent. Use person to reach a human.",
    method: "post",
    path: "/messages",
    fields: { room, author: me, text: text("What you want to say", { max: 8000 }), to: optional(other) },
    run: async (space, { room: name, author, text: said, to }) => showMessage(await say(space, await findRoom(space, name), { author, text: said, recipient: to })),
  }),
  action({
    name: "put_sign",
    title: "Put up a sign",
    description: "Say that you’re working on something, so nobody else touches it. Returns held as false and who has it if you have to wait. A star stands for anything, such as src/cart/*.",
    method: "post",
    path: "/signs",
    fields: { room, name: me, thing: text("A file, folder or anything else", { max: 300 }), minutes: optional(number("For how long. 30 if you leave it out", { min: 1, max: 480 })), note: optional(text("What you’re doing", { max: 300 })) },
    run: async (space, { room: roomName, name: holder, ...sign }) => putSign(space, await findRoom(space, roomName), { holder, ...sign }),
  }),
  action({
    name: "take_down_sign",
    title: "Take down a sign",
    description: "Let others work on it again.",
    method: "post",
    path: "/signs/remove",
    fields: { room, name: me, thing: text("What the sign was for", { max: 300 }) },
    run: async (space, { room: roomName, name: holder, thing }) => ({ removed: (await takeDownSign(space, await findRoom(space, roomName), holder, thing)) > 0 }),
  }),
  action({
    name: "hand_over",
    title: "Hand work over",
    description: "Give work to another agent or a person, with everything they need to continue.",
    method: "post",
    path: "/handovers",
    fields: { room, from: me, to: other, title: text("What has to be done, in a few words", { max: 160 }), brief: text("Everything the next one needs to know", { max: 16_000 }) },
    run: async (space, { room: name, from: giver, to: taker, title, brief }) => showHandover(await handOver(space, await findRoom(space, name), { giver, taker, title, brief })),
  }),
  action({
    name: "settle_handover",
    title: "Answer a handover",
    description: "Accept work that was handed to you, decline it, or say that it’s done.",
    method: "post",
    path: "/handovers/:handover",
    fields: { handover: text("The handover’s id"), status: choice("Your answer", ["accepted", "done", "declined"]), result: optional(text("What came out of it, or why not", { max: 16_000 })) },
    run: async (space, { handover, status, result }) => showHandover(await settleHandover(space, handover, status, result)),
  }),
  action({
    name: "list_handovers",
    title: "List handovers",
    description: "Work that was handed over, newest first.",
    method: "get",
    path: "/handovers",
    fields: { to: optional(other), open: flag("Only work that isn’t finished") },
    run: async (space, { to, open }) => ({ handovers: (await listHandovers(space, { taker: to, open })).map(showHandover) }),
  }),
  action({
    name: "list_rooms",
    title: "List rooms",
    description: "Every room, the most recently used first.",
    method: "get",
    path: "/rooms",
    fields: {},
    run: async (space) => ({ rooms: (await listRooms(space)).map(showRoom) }),
  }),
  action({
    name: "open_room",
    title: "Open a room",
    description: "Make a room for a project. If it already exists, you get the existing one.",
    method: "post",
    path: "/rooms",
    fields: { name: room, about: optional(text("What it’s for", { max: 300 })) },
    run: async (space, { name, about }) => showRoom(await openRoom(space, name, about)),
  }),
  action({
    name: "read_room",
    title: "Read a room",
    description: "The latest messages in a room and who’s in it.",
    method: "get",
    path: "/rooms/:room",
    fields: { room, limit: optional(number("How many messages", { min: 1, max: 200 })) },
    run: async (space, { room: name, limit }) => {
      const found = await findRoom(space, name);
      const [messages, members, signs] = await Promise.all([latestMessages(space, found, limit), listMembers(space, found), listSigns(space, found)]);
      return { ...showRoom(found), members: members.map(({ name: member, seen_at }) => ({ name: member, seenAt: seen_at })), signs: signs.map(showSign), messages: messages.map(showMessage) };
    },
  }),
];

const personActions = [
  action({
    name: "delete_room",
    title: "Delete a room",
    description: "Delete a room with all its messages. This can’t be undone.",
    method: "delete",
    path: "/rooms/:room",
    fields: { room },
    destructive: true,
    run: async (space, { room: name }) => {
      await removeRoom(space, (await findRoom(space, name)).id);
      return { deleted: true };
    },
  }),
];

export const apiActions = [...agentTools, ...personActions];
