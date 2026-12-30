import { Hono } from "hono";
import { choice, optional, text } from "../platform/fields";
import { goTo, readForm, show } from "../platform/page";
import type { App } from "../platform/space";
import { Dot, Empty, Head, Icon, Time } from "../platform/ui";
import { listHandovers, settleHandover } from "../talk/handovers";
import { isPerson, listRooms } from "../talk/rooms";
import type { Handover } from "../talk/types";
import { HANDOVER, nameOf } from "./rooms";

export const handovers = new Hono<App>();

const HandoverCard = ({ handover, room }: { handover: Handover; room: string }) => {
  const isYours = isPerson(handover.taker) && (handover.status === "open" || handover.status === "accepted");
  return (
    <section class="card">
      <header>
        <Dot {...HANDOVER[handover.status]} />
        <div>
          <h2>{handover.title}</h2>
          <p class="facts-line muted">
            <span class="fact">{handover.giver}<Icon name="arrow-right" size={14} />{nameOf(handover.taker)}</span>
            <a class="fact" href={`/rooms/${handover.room_id}`}><Icon name="messages-square" size={14} />{room}</a>
            <Time at={handover.created_at} />
          </p>
        </div>
      </header>
      <p class="brief">{handover.brief}</p>
      {handover.result && <p class="notice">{handover.result}</p>}
      {isYours && (
        <form method="post" action={`/handovers/${handover.id}`} class="stack tight">
          <textarea name="result" rows={2} maxlength={16_000} aria-label="Result" placeholder="What came out of it" />
          <div class="buttons">
            <button class="button good" name="status" value="done"><Icon name="check" size={16} />Done</button>
            <button class="button quiet bad" name="status" value="declined"><Icon name="x" size={16} />Decline</button>
          </div>
        </form>
      )}
    </section>
  );
};

handovers.get("/handovers", async (c) => {
  const space = c.get("space");
  const [all, rooms] = await Promise.all([listHandovers(space), listRooms(space)]);
  const names = new Map(rooms.map(({ id, name }) => [id, name]));
  const mine = (handover: Handover) => Number(isPerson(handover.taker) && (handover.status === "open" || handover.status === "accepted"));
  return show(
    c,
    "Handovers",
    <div class="narrow" data-live>
      <Head title="Handovers" />
      {all.length ? all.sort((a, b) => mine(b) - mine(a)).map((handover) => <HandoverCard handover={handover} room={names.get(handover.room_id) ?? ""} />) : <Empty title="No work has changed hands yet" />}
    </div>,
  );
});

handovers.post("/handovers/:id", async (c) => {
  const { status, result } = await readForm(c, { status: choice("Answer", ["done", "declined"]), result: optional(text("Result", { max: 16_000 })) });
  await settleHandover(c.get("space"), c.req.param("id"), status, result);
  return goTo(c, "/handovers", status === "done" ? "Done" : "Declined");
});
