import multiprocessing as mp

from fastapi.testclient import TestClient
from group import app

client = TestClient(app)


def _post(text: str) -> None:
    client.post("/group", json={"lang": "it", "text": text})


def test_stare_per_walk_terminates_at_root():
    # Walking up the head chain must stop at the root (whose head is itself).
    p = mp.get_context("fork").Process(
        target=_post,
        args=("— Questo legno è capitato a tempo; voglio servirmene per fare una gamba di tavolino.",),
    )
    p.start()
    p.join(timeout=60)
    hung = p.is_alive()
    if hung:
        p.kill()
    assert not hung, "grouping hung (infinite loop walking dependency heads)"
