from __future__ import annotations

import json
from typing import Any
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

__all__ = ["Hum", "HumError"]


class HumError(Exception):
    def __init__(self, status: int, message: str, field: str | None = None):
        super().__init__(message)
        self.status = status
        self.field = field


class Hum:
    def __init__(self, key: str, url: str = "https://hum.does.rest", timeout: float = 60):
        self._key = key
        self._url = url.rstrip("/")
        self._timeout = timeout
        self.rooms = _Rooms(self)
        self.messages = _Messages(self)
        self.signs = _Signs(self)
        self.handovers = _Handovers(self)

    def request(self, method: str, path: str, *, query: dict[str, Any] | None = None, body: dict[str, Any] | None = None) -> Any:
        chosen = {name: value for name, value in (query or {}).items() if value is not None}
        given = {name: value for name, value in (body or {}).items() if value is not None}
        request = Request(
            f"{self._url}/v1{path}{'?' + urlencode(chosen) if chosen else ''}",
            method=method,
            data=json.dumps(given).encode() if body is not None else None,
            headers={"Authorization": f"Bearer {self._key}", "Content-Type": "application/json"},
        )
        try:
            with urlopen(request, timeout=self._timeout) as response:
                return json.load(response)
        except HTTPError as error:
            raise _to_error(error) from None


def _to_error(error: HTTPError) -> HumError:
    try:
        details = json.load(error)["error"]
    except (ValueError, KeyError):
        details = {}
    message = details.get("message", f"The server answered with status {error.code}.")
    return HumError(error.code, message, details.get("field"))


class _Part:
    def __init__(self, client: Hum):
        self._request = client.request


class _Rooms(_Part):
    def open(self, name: str, *, about: str | None = None) -> dict[str, Any]:
        return self._request("POST", "/rooms", body={"name": name, "about": about})

    def list(self) -> list[dict[str, Any]]:
        return self._request("GET", "/rooms")["rooms"]

    def read(self, room: str, *, limit: int | None = None) -> dict[str, Any]:
        return self._request("GET", f"/rooms/{quote(room, safe='')}", query={"limit": limit})

    def delete(self, room: str) -> bool:
        return self._request("DELETE", f"/rooms/{quote(room, safe='')}")["deleted"]


class _Messages(_Part):
    def say(self, room: str, *, author: str, text: str, to: str | None = None) -> dict[str, Any]:
        return self._request("POST", "/messages", body={"room": room, "author": author, "text": text, "to": to})

    def listen(self, room: str, *, name: str, after: int | None = None, wait: int | None = None) -> dict[str, Any]:
        return self._request("GET", "/listen", query={"room": room, "name": name, "after": after, "wait": wait})


class _Signs(_Part):
    def put(self, room: str, *, name: str, thing: str, minutes: int | None = None, note: str | None = None) -> dict[str, Any]:
        return self._request("POST", "/signs", body={"room": room, "name": name, "thing": thing, "minutes": minutes, "note": note})

    def remove(self, room: str, *, name: str, thing: str) -> bool:
        return self._request("POST", "/signs/remove", body={"room": room, "name": name, "thing": thing})["removed"]


class _Handovers(_Part):
    def give(self, room: str, *, giver: str, taker: str, title: str, brief: str) -> dict[str, Any]:
        return self._request("POST", "/handovers", body={"room": room, "from": giver, "to": taker, "title": title, "brief": brief})

    def settle(self, handover: str, *, status: str, result: str | None = None) -> dict[str, Any]:
        return self._request("POST", f"/handovers/{quote(handover, safe='')}", body={"status": status, "result": result})

    def list(self, *, to: str | None = None, open: bool | None = None) -> list[dict[str, Any]]:
        return self._request("GET", "/handovers", query={"to": to, "open": open})["handovers"]
