from fastapi.testclient import TestClient
from group import app

client = TestClient(app)


def find_group_for_text(data: dict, text: str) -> dict | None:
    for g in data["groups"]:
        if g["surface"] == text:
            return g
    return None


def test_perfect_aux_with_participle_groups_them():
    resp = client.post(
        "/group",
        json={"lang": "nl", "text": "Hij had gewaarschuwd voor het gevaar."},
    )
    data = resp.json()
    g = find_group_for_text(data, "had gewaarschuwd")
    assert g is not None, f"expected 'had gewaarschuwd' group, got {data['groups']}"
    assert g["type"] == "perfect"
    assert g["head"] == "gewaarschuwd"
    assert g["lemma"] == "waarschuwen"

    grouped_token_texts = [t["text"] for t in data["tokens"] if t["groupId"] == g["id"]]
    assert grouped_token_texts == ["had", "gewaarschuwd"]


def test_passive_aux_with_participle_groups_them():
    resp = client.post(
        "/group",
        json={"lang": "nl", "text": "De brief werd gisteren geschreven."},
    )
    data = resp.json()
    g = find_group_for_text(data, "werd geschreven") or find_group_for_text(
        data, "werd gisteren geschreven"
    )
    assert g is not None, f"expected passive group, got {data['groups']}"
    assert g["type"] == "passive"
    assert g["head"] == "geschreven"
    assert g["lemma"] == "schrijven"
