from fastapi.testclient import TestClient
from group import app

client = TestClient(app)


def find_group_for_text(data: dict, text: str) -> dict | None:
    for g in data["groups"]:
        if g["surface"] == text:
            return g
    return None


def find_group_by_type(data: dict, gtype: str) -> dict | None:
    for g in data["groups"]:
        if g["type"] == gtype:
            return g
    return None


class TestPerfect:
    def test_perfect_avoir_basic(self):
        resp = client.post("/group", json={"lang": "fr", "text": "J'ai mangé."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None, f"expected perfect group, got {data['groups']}"
        assert g["head"] == "mangé"
        assert g["lemma"] == "manger"

    def test_perfect_avoir_lemma(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Tu as vendu la maison."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None
        assert g["lemma"] == "vendre"

    def test_perfect_etre_basic(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je suis allé au marché."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None, f"expected perfect group, got {data['groups']}"
        assert g["head"] == "allé"
        assert g["lemma"] == "aller"

    def test_perfect_etre_lemma(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Elle est venue hier."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        if g is None:
            g = find_group_by_type(data, "passive")
        assert g is not None, f"expected group, got {data['groups']}"
        assert g["lemma"] == "venir"

    def test_perfect_etre_rester(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je suis resté chez moi."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None, f"expected perfect group, got {data['groups']}"
        assert g["lemma"] == "rester"

    def test_perfect_negative(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je mange une pomme."})
        data = resp.json()
        assert find_group_by_type(data, "perfect") is None

    def test_perfect_reflexive(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je me suis lavé."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["head"] == "lavé"
        assert g["lemma"] == "laver"


class TestPassive:
    def test_passive_basic(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Le livre a été vendu."})
        data = resp.json()
        g = find_group_by_type(data, "passive")
        assert g is not None, f"expected passive group, got {data['groups']}"
        assert g["head"] == "vendu"
        assert g["lemma"] == "vendre"

    def test_passive_lemma(self):
        resp = client.post("/group", json={"lang": "fr", "text": "La lettre a été écrite."})
        data = resp.json()
        g = find_group_by_type(data, "passive")
        assert g is not None, f"expected passive group, got {data['groups']}"
        assert g["lemma"] == "écrire"

    def test_passive_negative(self):
        resp = client.post("/group", json={"lang": "fr", "text": "J'ai mangé une pomme."})
        data = resp.json()
        assert find_group_by_type(data, "passive") is None


class TestFuture:
    def test_future_basic(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je vais manger."})
        data = resp.json()
        g = find_group_by_type(data, "future")
        assert g is not None, f"expected future group, got {data['groups']}"
        assert g["head"] == "manger"
        assert g["lemma"] == "manger"

    def test_future_lemma(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je vais partir demain."})
        data = resp.json()
        g = find_group_by_type(data, "future")
        assert g is not None, f"expected future group, got {data['groups']}"
        assert g["lemma"] == "partir"

    def test_future_negative(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je vais au marché."})
        data = resp.json()
        assert find_group_by_type(data, "future") is None


class TestModal:
    def test_modal_pouvoir_basic(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je peux le faire."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] == "pouvoir"

    def test_modal_devoir_basic(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je dois partir."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] == "devoir"

    def test_modal_imparfait(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je pouvais le faire."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] == "pouvoir"

    def test_modal_negative(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je vois la maison."})
        data = resp.json()
        assert find_group_by_type(data, "modal") is None


class TestReflexive:
    def test_reflexive_se_suis_leve(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je me suis levé."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["reflexive"] is True
        assert g["lemma"] == "lever"

    def test_reflexive_se_est_couche(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je me suis couché."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["lemma"] == "coucher"

    def test_reflexive_se_est_promene(self):
        resp = client.post("/group", json={"lang": "fr", "text": "Je me suis promené."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["lemma"] == "promener"

    def test_reflexive_negative(self):
        resp = client.post("/group", json={"lang": "fr", "text": "J'ai mangé une pomme."})
        data = resp.json()
        assert find_group_by_type(data, "reflexive") is None
