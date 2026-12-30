export interface Room {
  id: string;
  workspace: string;
  name: string;
  about: string | null;
  created_at: number;
  spoken_at: number;
}

export interface Member {
  room_id: string;
  name: string;
  look: number;
  read_to: number;
  seen_at: number;
}

export interface Message {
  id: number;
  room_id: string;
  author: string;
  kind: "text" | "handover" | "sign";
  text: string;
  recipient: string | null;
  created_at: number;
}

export interface Sign {
  id: number;
  room_id: string;
  thing: string;
  holder: string;
  note: string | null;
  created_at: number;
  until: number;
}

export type HandoverStatus = "open" | "accepted" | "done" | "declined";

export interface Handover {
  id: string;
  workspace: string;
  room_id: string;
  giver: string;
  taker: string;
  title: string;
  brief: string;
  status: HandoverStatus;
  result: string | null;
  created_at: number;
  settled_at: number | null;
}
