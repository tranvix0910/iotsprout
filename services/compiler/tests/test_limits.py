import asyncio

from app.limits import ConcurrencyLimiter, RateLimiter


def test_rate_limit_per_client_with_sliding_window():
    now = [0.0]
    rl = RateLimiter(limit=2, window_s=60, clock=lambda: now[0])
    assert rl.allow("a") and rl.allow("a")
    assert not rl.allow("a")
    assert rl.allow("b")  # other clients are unaffected
    now[0] = 60.0
    assert rl.allow("a")


def test_concurrency_limit_turns_away_after_queue_timeout():
    async def scenario():
        cl = ConcurrencyLimiter(max_running=1, queue_timeout_s=0.05)
        assert await cl.acquire()
        assert not await cl.acquire()  # slot taken, waits 50 ms then gives up
        cl.release()
        assert await cl.acquire()

    asyncio.run(scenario())
