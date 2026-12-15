"""Per-client rate limit and a cap on concurrent compiles."""

import asyncio
import time
from collections import deque
from collections.abc import Callable


class RateLimiter:
    """Sliding window: at most `limit` calls per `window_s` seconds per client."""

    def __init__(
        self, limit: int, window_s: float, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.limit = limit
        self.window_s = window_s
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}

    def allow(self, client: str) -> bool:
        now = self._clock()
        hits = self._hits.setdefault(client, deque())
        while hits and hits[0] <= now - self.window_s:
            hits.popleft()
        if len(hits) >= self.limit:
            return False
        hits.append(now)
        if len(self._hits) > 10_000:  # drop idle clients so memory stays bounded
            self._hits = {k: v for k, v in self._hits.items() if v and v[-1] > now - self.window_s}
        return True


class ConcurrencyLimiter:
    """Runs at most `max_running` compiles; a request that waits longer than `queue_timeout_s`
    is turned away."""

    def __init__(self, max_running: int, queue_timeout_s: float) -> None:
        self._sem = asyncio.Semaphore(max_running)
        self.queue_timeout_s = queue_timeout_s

    async def acquire(self) -> bool:
        try:
            await asyncio.wait_for(self._sem.acquire(), self.queue_timeout_s)
        except TimeoutError:
            return False
        return True

    def release(self) -> None:
        self._sem.release()
