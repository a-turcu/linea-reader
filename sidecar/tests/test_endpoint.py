from fastapi.testclient import TestClient
from group import app

client = TestClient(app)


def test_group_returns_tokens_with_no_groups_for_simple_sentence():
    resp = client.post("/group", json={"lang": "nl", "text": "Het regent."})
    assert resp.status_code == 200
    data = resp.json()
    assert [t["text"] for t in data["tokens"] if t["text"].strip()] == ["Het", "regent", "."]
    for tok in data["tokens"]:
        assert tok["groupId"] is None
        assert "start" in tok and "end" in tok
    assert data["groups"] == []
