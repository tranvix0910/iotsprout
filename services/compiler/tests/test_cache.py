from app.cache import LRUCache, cache_key


def test_key_changes_with_each_input():
    base = cache_key("code", "arduino:avr:uno", "cli 1.6.0")
    assert base == cache_key("code", "arduino:avr:uno", "cli 1.6.0")
    assert base != cache_key("code2", "arduino:avr:uno", "cli 1.6.0")
    assert base != cache_key("code", "arduino:avr:nano", "cli 1.6.0")
    assert base != cache_key("code", "arduino:avr:uno", "cli 1.7.0")


def test_key_parts_cannot_be_shifted():
    assert cache_key("ab", "c", "t") != cache_key("a", "bc", "t")


def test_lru_evicts_least_recently_used():
    c: LRUCache[int] = LRUCache(2)
    c.put("a", 1)
    c.put("b", 2)
    assert c.get("a") == 1  # "a" is now most recent
    c.put("c", 3)
    assert c.get("b") is None
    assert (c.get("a"), c.get("c"), len(c)) == (1, 3, 2)
