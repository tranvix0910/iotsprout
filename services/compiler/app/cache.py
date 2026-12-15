"""In-memory LRU cache of compile results, keyed by everything that affects the output."""

import hashlib
from collections import OrderedDict


def cache_key(code: str, board: str, toolchain: str) -> str:
    h = hashlib.sha256()
    for part in (toolchain, board, code):
        h.update(part.encode())
        h.update(b"\0")
    return h.hexdigest()


class LRUCache[T]:
    def __init__(self, max_entries: int) -> None:
        self.max_entries = max_entries
        self._data: OrderedDict[str, T] = OrderedDict()

    def get(self, key: str) -> T | None:
        if key not in self._data:
            return None
        self._data.move_to_end(key)
        return self._data[key]

    def put(self, key: str, value: T) -> None:
        self._data[key] = value
        self._data.move_to_end(key)
        while len(self._data) > self.max_entries:
            self._data.popitem(last=False)

    def __len__(self) -> int:
        return len(self._data)
