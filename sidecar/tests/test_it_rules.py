from fastapi.testclient import TestClient
from group import app

client = TestClient(app)


def find_group_by_type(data: dict, gtype: str) -> dict | None:
    for g in data["groups"]:
        if g["type"] == gtype:
            return g
    return None


class TestPerfect:
    def test_perfect_avere_basic(self):
        resp = client.post("/group", json={"lang": "it", "text": "Ho mangiato la mela."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None, f"expected perfect group, got {data['groups']}"
        assert g["head"] == "mangiato"
        assert g["lemma"] == "mangiare"

    def test_perfect_avere_lemma(self):
        resp = client.post("/group", json={"lang": "it", "text": "Ho venduto la casa."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None
        assert g["lemma"] == "vendere"

    def test_perfect_essere_basic(self):
        resp = client.post("/group", json={"lang": "it", "text": "Sono andato al mercato."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None, f"expected perfect group, got {data['groups']}"
        assert g["head"] == "andato"
        assert g["lemma"] == "andare"

    def test_perfect_essere_lemma(self):
        resp = client.post("/group", json={"lang": "it", "text": "È venuto ieri."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None, f"expected perfect group, got {data['groups']}"
        assert g["lemma"] == "venire"

    def test_perfect_essere_restare(self):
        resp = client.post("/group", json={"lang": "it", "text": "Sono restato a casa."})
        data = resp.json()
        g = find_group_by_type(data, "perfect")
        assert g is not None, f"expected perfect group, got {data['groups']}"
        assert g["lemma"] == "restare"

    def test_perfect_negative(self):
        resp = client.post("/group", json={"lang": "it", "text": "Mangio una mela."})
        data = resp.json()
        assert find_group_by_type(data, "perfect") is None

    def test_perfect_reflexive(self):
        resp = client.post("/group", json={"lang": "it", "text": "Mi sono svegliato."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["head"] == "svegliato"
        assert g["lemma"] == "svegliare"


class TestPassive:
    def test_passive_basic(self):
        resp = client.post("/group", json={"lang": "it", "text": "Il libro è stato venduto."})
        data = resp.json()
        g = find_group_by_type(data, "passive")
        assert g is not None, f"expected passive group, got {data['groups']}"
        assert g["head"] == "venduto"
        assert g["lemma"] == "vendere"

    def test_passive_lemma(self):
        resp = client.post("/group", json={"lang": "it", "text": "La lettera è stata scritta."})
        data = resp.json()
        g = find_group_by_type(data, "passive")
        assert g is not None, f"expected passive group, got {data['groups']}"
        assert g["lemma"] in {"scrivere", "scritta"}

    def test_passive_negative(self):
        resp = client.post("/group", json={"lang": "it", "text": "Ho mangiato una mela."})
        data = resp.json()
        assert find_group_by_type(data, "passive") is None

    def test_passive_passato_semplice(self):
        resp = client.post("/group", json={"lang": "it", "text": "Il libro fu letto."})
        data = resp.json()
        g = find_group_by_type(data, "passive")
        assert g is not None, f"expected passive group, got {data['groups']}"
        assert g["head"] == "letto"
        assert g["lemma"] == "leggere"


class TestFuture:
    def test_future_basic(self):
        resp = client.post("/group", json={"lang": "it", "text": "Vado a mangiare."})
        data = resp.json()
        g = find_group_by_type(data, "future")
        assert g is not None, f"expected future group, got {data['groups']}"
        assert g["head"] == "mangiare"
        assert g["lemma"] == "mangiare"

    def test_future_lemma(self):
        resp = client.post("/group", json={"lang": "it", "text": "Vado a partire domani."})
        data = resp.json()
        g = find_group_by_type(data, "future")
        assert g is not None, f"expected future group, got {data['groups']}"
        assert g["lemma"] == "partire"

    def test_future_negative(self):
        resp = client.post("/group", json={"lang": "it", "text": "Vado a scuola."})
        data = resp.json()
        assert find_group_by_type(data, "future") is None


class TestModal:
    def test_modal_potere_basic(self):
        resp = client.post("/group", json={"lang": "it", "text": "Posso farlo."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] in {"potere", "potere"}

    def test_modal_dovere_basic(self):
        resp = client.post("/group", json={"lang": "it", "text": "Devo partire."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] in {"dovere", "dovere"}

    def test_modal_volere(self):
        resp = client.post("/group", json={"lang": "it", "text": "Volevo parlare."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] in {"volere", "volevo"}

    def test_modal_conditional(self):
        resp = client.post("/group", json={"lang": "it", "text": "Potrei farlo."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] in {"potere", "potrei"}

    def test_modal_past(self):
        resp = client.post("/group", json={"lang": "it", "text": "Ho dovuto partire."})
        data = resp.json()
        g = find_group_by_type(data, "modal")
        assert g is not None, f"expected modal group, got {data['groups']}"
        assert g["modal"] in {"dovere", "dovere"}

    def test_modal_negative(self):
        resp = client.post("/group", json={"lang": "it", "text": "Vedo la casa."})
        data = resp.json()
        assert find_group_by_type(data, "modal") is None


class TestProgressive:
    def test_progressive_basic(self):
        resp = client.post("/group", json={"lang": "it", "text": "Sto parlando."})
        data = resp.json()
        g = find_group_by_type(data, "progressive")
        assert g is not None, f"expected progressive group, got {data['groups']}"
        assert g["head"] == "parlando"
        assert g["lemma"] == "parlare"

    def test_progressive_imperfect(self):
        resp = client.post("/group", json={"lang": "it", "text": "Stavo parlando."})
        data = resp.json()
        g = find_group_by_type(data, "progressive")
        assert g is not None, f"expected progressive group, got {data['groups']}"
        assert g["lemma"] == "parlare"

    def test_progressive_negative(self):
        resp = client.post("/group", json={"lang": "it", "text": "Mangio una mela."})
        data = resp.json()
        assert find_group_by_type(data, "progressive") is None


class TestReflexive:
    def test_reflexive_mi_sono_svegliato(self):
        resp = client.post("/group", json={"lang": "it", "text": "Mi sono svegliato."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["reflexive"] is True
        assert g["lemma"] == "svegliare"

    def test_reflexive_si_è_alzato(self):
        resp = client.post("/group", json={"lang": "it", "text": "Si è alzato."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["lemma"] == "alzare"

    def test_reflexive_ci_siamo_svegliati(self):
        resp = client.post("/group", json={"lang": "it", "text": "Ci siamo svegliati."})
        data = resp.json()
        g = find_group_by_type(data, "reflexive")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["lemma"] == "svegliare"

    def test_reflexive_negative(self):
        resp = client.post("/group", json={"lang": "it", "text": "Ho mangiato una mela."})
        data = resp.json()
        assert find_group_by_type(data, "reflexive") is None

    def test_reflexive_impersonal_negative(self):
        resp = client.post("/group", json={"lang": "it", "text": "Si dice che è vero."})
        data = resp.json()
        assert find_group_by_type(data, "reflexive") is None
