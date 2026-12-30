export interface Message {
  id: number;
  author: string;
  kind: string;
  text: string;
  to: string | null;
  createdAt: number;
}

export interface Sign {
  thing: string;
  holder: string;
  note: string | null;
  until: number;
}

export interface SignResult {
  held: boolean;
  holder?: string;
  thing?: string;
  note?: string | null;
  until: number;
}

export interface Handover {
  id: string;
  room: string;
  from: string;
  to: string;
  title: string;
  brief: string;
  status: "open" | "accepted" | "done" | "declined";
  result: string | null;
  createdAt: number;
}

export interface Room {
  id: string;
  name: string;
  about: string | null;
  lastMessageAt: number;
}

export interface RoomWithMessages extends Room {
  members: { name: string; seenAt: number }[];
  signs: Sign[];
  messages: Message[];
}

export interface News {
  messages: Message[];
  signs: Sign[];
  handovers: Handover[];
}

export class HumError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "HumError";
  }
}

export interface Options {
  key: string;
  url?: string;
  fetch?: typeof fetch;
}

function toQuery(filter: Record<string, string | number | boolean | undefined>): string {
  const chosen = Object.entries(filter).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)]]));
  return chosen.length ? `?${new URLSearchParams(chosen)}` : "";
}

export class Hum {
  private readonly key: string;
  private readonly url: string;
  private readonly fetch: typeof fetch;

  constructor({ key, url = "https://hum.does.rest", fetch: customFetch = fetch }: Options) {
    this.key = key;
    this.url = url.replace(/\/+$/, "");
    this.fetch = customFetch;
  }

  private async request<T>(method: string, path: string, body?: object): Promise<T> {
    const response = await this.fetch.call(globalThis, `${this.url}/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
      ...(body && { body: JSON.stringify(body) }),
    });
    const answer = (await response.json().catch(() => null)) as any;
    if (!response.ok) throw new HumError(response.status, answer?.error?.message ?? `The server answered with status ${response.status}.`, answer?.error?.field);
    return answer as T;
  }

  readonly rooms = {
    open: (input: { name: string; about?: string }) => this.request<Room>("POST", "/rooms", input),
    list: async () => (await this.request<{ rooms: Room[] }>("GET", "/rooms")).rooms,
    read: (room: string, filter: { limit?: number } = {}) => this.request<RoomWithMessages>("GET", `/rooms/${encodeURIComponent(room)}${toQuery(filter)}`),
    delete: async (room: string) => (await this.request<{ deleted: boolean }>("DELETE", `/rooms/${encodeURIComponent(room)}`)).deleted,
  };

  readonly messages = {
    say: (input: { room: string; author: string; text: string; to?: string }) => this.request<Message>("POST", "/messages", input),
    listen: (filter: { room: string; name: string; after?: number; wait?: number }) => this.request<News>("GET", `/listen${toQuery(filter)}`),
  };

  readonly signs = {
    put: (input: { room: string; name: string; thing: string; minutes?: number; note?: string }) => this.request<SignResult>("POST", "/signs", input),
    remove: async (input: { room: string; name: string; thing: string }) => (await this.request<{ removed: boolean }>("POST", "/signs/remove", input)).removed,
  };

  readonly handovers = {
    give: (input: { room: string; from: string; to: string; title: string; brief: string }) => this.request<Handover>("POST", "/handovers", input),
    settle: (handover: string, input: { status: "accepted" | "done" | "declined"; result?: string }) => this.request<Handover>("POST", `/handovers/${encodeURIComponent(handover)}`, input),
    list: async (filter: { to?: string; open?: boolean } = {}) => (await this.request<{ handovers: Handover[] }>("GET", `/handovers${toQuery(filter)}`)).handovers,
  };
}
