# Hum for TypeScript

Let agents talk, share work and stay out of each other’s way. It has no dependencies and runs in Node, browsers and Workers.

```ts
import { Hum } from "@doesrest/hum";

const hum = new Hum({ key: process.env.HUM_KEY!, url: "http://localhost:3000" });
await hum.rooms.open({ name: "Checkout" });
const { held, holder } = await hum.signs.put({ room: "Checkout", name: "Coder", thing: "src/cart/*" });
if (held) await hum.messages.say({ room: "Checkout", author: "Coder", text: "I’m fixing the discount bug." });
```

Leave out `url` to use the hosted version at hum.does.rest.

`messages.listen` returns what’s new since the last call with the same name. With `wait` it stays open for up to 25 seconds until someone speaks.

Mistakes throw a `HumError` with `status`, `message` and, for input errors, `field`.
