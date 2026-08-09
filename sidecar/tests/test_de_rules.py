from fastapi.testclient import TestClient
from group import app

client = TestClient(app)


def find_group_for_text(data: dict, text: str) -> dict | None:
    for g in data["groups"]:
        if g["surface"] == text:
            return g
    return None


def test_perfect_haben():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Er hat die Arbeit gemacht."},
    )
    data = resp.json()
    g = find_group_for_text(data, "hat gemacht")
    assert g is not None, f"expected 'hat gemacht' group, got {data['groups']}"
    assert g["type"] == "perfect"
    assert g["head"] == "gemacht"
    assert g["lemma"] == "machen"


def test_perfect_sein():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Er ist nach Hause gegangen."},
    )
    data = resp.json()
    g = find_group_for_text(data, "ist gegangen")
    assert g is not None, f"expected 'ist gegangen' group, got {data['groups']}"
    assert g["type"] == "perfect"
    assert g["head"] == "gegangen"
    assert g["lemma"] == "gehen"


def test_passive_werden():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Das Buch wird gelesen."},
    )
    data = resp.json()
    g = find_group_for_text(data, "wird gelesen")
    assert g is not None, f"expected passive group, got {data['groups']}"
    assert g["type"] == "passive"
    assert g["head"] == "gelesen"
    assert g["lemma"] == "lesen"


def test_passive_sein_worden():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Das Buch ist gelesen worden."},
    )
    data = resp.json()
    g = find_group_for_text(data, "ist gelesen worden") or find_group_for_text(data, "gelesen worden")
    assert g is not None, f"expected passive group, got {data['groups']}"
    assert g["type"] == "passive"
    assert g["head"] == "gelesen"


def test_future_werden_infinitive():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Er wird morgen anrufen."},
    )
    data = resp.json()
    g = find_group_for_text(data, "wird anrufen")
    assert g is not None, f"expected future group, got {data['groups']}"
    assert g["type"] == "future"
    assert g["head"] == "anrufen"
    assert g["lemma"] == "anrufen"


def test_future_passive():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Er wird angerufen werden."},
    )
    data = resp.json()
    g = find_group_for_text(data, "wird angerufen werden")
    assert g is not None, f"expected future passive group, got {data['groups']}"
    assert g["type"] == "future"
    assert g["surface"] == "wird angerufen werden"


def test_separable_svp():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Er ruft an."},
    )
    data = resp.json()
    sep = next((g for g in data["groups"] if g["type"] == "separable"), None)
    assert sep is not None, f"expected separable group for 'Er ruft an.', got {data['groups']}"
    assert sep["surface"] == "ruft an"
    assert sep["head"] == "ruft"
    assert sep["lemma"].startswith("an")


def test_perfect_reflexive():
    resp = client.post(
        "/group",
        json={"lang": "de", "text": "Er hat sich gemeldet."},
    )
    data = resp.json()
    g = find_group_for_text(data, "hat gemeldet")
    assert g is not None, f"expected 'hat gemeldet' group, got {data['groups']}"
    assert g["type"] == "perfect"
    assert g["reflexive"] == True