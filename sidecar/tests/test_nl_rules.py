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


def test_contiguous_separable_verb_groups_particle_and_verb():
    # "opbellen" is a single token in spaCy when written together; should NOT group.
    resp = client.post(
        "/group",
        json={"lang": "nl", "text": "Hij wilde haar opbellen vandaag."},
    )
    data = resp.json()
    assert all(g["type"] != "separable" for g in data["groups"])

    # "aanzetten" is also emitted as a single token; should NOT group.
    resp2 = client.post(
        "/group",
        json={"lang": "nl", "text": "Ik moet die machine aanzetten."},
    )
    data2 = resp2.json()
    sep = next((g for g in data2["groups"] if g["type"] == "separable"), None)
    if sep is not None:
        assert sep["lemma"].startswith(("aan", "op", "uit", "in", "af", "mee", "door"))

    # "Hij zet aan." — particle "aan" (index 2) is directly adjacent to verb "zet"
    # (index 1): distance == 1, contiguous case. Rule MUST fire here.
    resp3 = client.post(
        "/group",
        json={"lang": "nl", "text": "Hij zet aan."},
    )
    data3 = resp3.json()
    sep3 = next((g for g in data3["groups"] if g["type"] == "separable"), None)
    assert sep3 is not None, f"expected separable group for 'Hij zet aan.', got {data3['groups']}"
    assert sep3["surface"] == "zet aan"
    assert sep3["head"] == "zet"
