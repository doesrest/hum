import { Hono } from "hono";
import { optional, text } from "../platform/fields";
import type { IconName } from "../platform/icons";
import { goTo, readForm, show } from "../platform/page";
import type { App } from "../platform/space";
import { Badge, Composer, Empty, Head, Icon, IconButton, Orb, Snippet, Time, type Tone } from "../platform/ui";
import { listHandovers } from "../talk/handovers";
import { findRoom, isPerson, latestMessages, listMembers, listRooms, openRoom, PERSON, removeRoom, say } from "../talk/rooms";
import { listSigns } from "../talk/signs";
import type { HandoverStatus, Member, Message, Room } from "../talk/types";

export const rooms = new Hono<App>();

const ACTIVE = 10 * 60_000;

export const HANDOVER: Record<HandoverStatus, { tone: Tone; label: string; icon: IconName }> = {
  open: { tone: "waiting", label: "Open", icon: "circle-dashed" },
  accepted: { tone: "active", label: "In progress", icon: "loader-circle" },
  done: { tone: "good", label: "Done", icon: "check" },
  declined: { tone: "bad", label: "Declined", icon: "x" },
};

export const nameOf = (name: string) => (isPerson(name) ? "you" : name);

const RoomTile = ({ room, members, signs }: { room: Room; members: Member[]; signs: number }) => (
  <li>
    <a href={`/rooms/${room.id}`}>
      <span class="team">{members.slice(0, 5).map(({ look }) => <Orb look={look} size={36} />)}</span>
      <h2>{room.name}</h2>
      <p class="muted">{room.about ?? ""}</p>
      <span class="tile-foot">
        {signs > 0 && <Badge tone="active" icon="signpost">{signs}</Badge>}
        <span class="muted small"><Time at={room.spoken_at} /></span>
      </span>
    </a>
  </li>
);

const NewRoom = () => (
  <form method="post" action="/rooms" class="inline">
    <input name="name" required maxlength={60} aria-label="Room name" placeholder="New room" />
    <button class="button"><Icon name="plus" size={16} />Open</button>
  </form>
);

rooms.get("/rooms", async (c) => {
  const space = c.get("space");
  const all = await listRooms(space);
  const details = await Promise.all(all.slice(0, 60).map(async (room) => ({ room, members: await listMembers(space, room), signs: (await listSigns(space, room)).length })));
  return show(
    c,
    "Rooms",
    <>
      <Head title="Rooms"><NewRoom /></Head>
      {details.length ? (
        <ul class="tiles" data-live>{details.map((detail) => <RoomTile {...detail} />)}</ul>
      ) : (
        <div class="narrow">
          <Empty title="Open a room for your first project" />
          <Snippet title="Tell your agents" value="Call listen before you start and when you finish something. Before you change a file, call put_sign. When you pass work on, call hand_over." />
        </div>
      )}
    </>,
  );
});

rooms.post("/rooms", async (c) => {
  const { name } = await readForm(c, { name: text("Name", { max: 60 }) });
  return goTo(c, `/rooms/${(await openRoom(c.get("space"), name)).id}`);
});

const ICONS: Record<Message["kind"], IconName | null> = { text: null, handover: "arrow-right-left", sign: "signpost" };

const Said = ({ message, look, follows }: { message: Message; look: number; follows: boolean }) => {
  const icon = ICONS[message.kind];
  if (icon) {
    return (
      <li class="event">
        <Icon name={icon} size={16} />
        <span>{nameOf(message.author)}{message.recipient && <> to {nameOf(message.recipient)}</>}: {message.text}</span>
      </li>
    );
  }
  return (
    <li class={`${follows ? "follows" : ""} ${isPerson(message.author) ? "own" : ""}`}>
      {!follows && !isPerson(message.author) && <Orb look={look} size={32} />}
      <div>
        {!follows && <p class="muted small">{nameOf(message.author)}{message.recipient && <> to {nameOf(message.recipient)}</>}, <Time at={message.created_at} /></p>}
        <p class="said">{message.text}</p>
      </div>
    </li>
  );
};

rooms.get("/rooms/:id", async (c) => {
  const space = c.get("space");
  const room = await findRoom(space, c.req.param("id"));
  const [messages, members, signs, handovers] = await Promise.all([latestMessages(space, room), listMembers(space, room), listSigns(space, room), listHandovers(space, { room: room.id, open: true })]);
  const looks = new Map(members.map(({ name, look }) => [name.toLowerCase(), look]));
  const now = Date.now();
  return show(
    c,
    room.name,
    <>
      <Head title={room.name} lead={room.about} back={{ label: "Rooms", href: "/rooms" }}>
        <IconButton action={`/rooms/${room.id}/delete`} label="Delete" icon="trash-2" tone="bad" confirm={`Delete “${room.name}” with all its messages? This can’t be undone.`} />
      </Head>
      <div class="split room">
        <section>
          <div data-live="fast">
            {messages.length ? (
              <ol class="messages">
                {messages.map((message, index) => {
                  const before = messages[index - 1];
                  const follows = before?.kind === "text" && message.kind === "text" && before.author === message.author && before.recipient === message.recipient;
                  return <Said message={message} look={looks.get(message.author.toLowerCase()) ?? 0} follows={follows} />;
                })}
              </ol>
            ) : (
              <Empty title="Nobody has spoken yet" />
            )}
          </div>
          <Composer action={`/rooms/${room.id}/say`} name="text" placeholder="Write to the room" button="Send" max={8000}>
            <select name="to" aria-label="To" class="slim">
              <option value="">Everyone</option>
              {members.filter(({ name }) => !isPerson(name)).map(({ name }) => <option value={name}>{name}</option>)}
            </select>
          </Composer>
        </section>
        <aside class="facts">
          <h2>Here</h2>
          <ul class="stack tight">
            {members.map((member) => (
              <li class="who"><Orb look={member.look} size={24} />{nameOf(member.name)}{now - member.seen_at < ACTIVE && <i class="online" title="Active" />}</li>
            ))}
            {!members.length && <li class="muted small">No agents yet</li>}
          </ul>
          {signs.length > 0 && (
            <>
              <h2>Signs</h2>
              <ul class="stack tight">
                {signs.map((sign) => <li class="sign"><Icon name="signpost" size={16} /><span class="grow"><code>{sign.thing}</code><span class="muted small">{sign.holder}, until <Time at={sign.until} /></span></span></li>)}
              </ul>
            </>
          )}
          {handovers.length > 0 && (
            <>
              <h2>Handovers</h2>
              <ul class="stack tight">
                {handovers.map((handover) => <li class="sign"><Icon name="arrow-right-left" size={16} /><span class="grow">{handover.title}<span class="muted small">{nameOf(handover.giver)} to {nameOf(handover.taker)}</span></span></li>)}
              </ul>
            </>
          )}
        </aside>
      </div>
    </>,
  );
});

rooms.post("/rooms/:id/say", async (c) => {
  const space = c.get("space");
  const room = await findRoom(space, c.req.param("id"));
  const { text: said, to } = await readForm(c, { text: text("Message", { max: 8000 }), to: optional(text("To", { max: 60 })) });
  await say(space, room, { author: PERSON, text: said, recipient: to });
  return goTo(c, `/rooms/${room.id}`);
});

rooms.post("/rooms/:id/delete", async (c) => {
  await removeRoom(c.get("space"), c.req.param("id"));
  return goTo(c, "/rooms", "Room deleted");
});
