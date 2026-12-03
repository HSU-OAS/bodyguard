from app.security import client_address


def test_vercel_uses_first_forwarded_address() -> None:
    assert client_address("127.0.0.1", "203.0.113.7", on_vercel=True) == "203.0.113.7"
    assert client_address("127.0.0.1", " 203.0.113.7 , 10.0.0.1", on_vercel=True) == "203.0.113.7"


def test_vercel_without_header_falls_back_to_peer() -> None:
    assert client_address("198.51.100.4", None, on_vercel=True) == "198.51.100.4"
    assert client_address("198.51.100.4", " , ", on_vercel=True) == "198.51.100.4"


def test_outside_vercel_ignores_forwarded_header() -> None:
    # 자체 서버에서는 사용자가 보낸 헤더로 횟수 제한을 피할 수 없어야 한다.
    assert client_address("198.51.100.4", "203.0.113.7", on_vercel=False) == "198.51.100.4"


def test_missing_peer_is_unknown() -> None:
    assert client_address(None, None, on_vercel=False) == "unknown"
