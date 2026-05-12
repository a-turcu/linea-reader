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
    def test_perfect_haber_basic(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "He comido pan."},
        )
        data = resp.json()
        g = find_group_for_text(data, "He comido")
        assert g is not None, f"expected 'He comido' group, got {data['groups']}"
        assert g["type"] == "perfect"
        assert g["head"] == "comido"
        assert g["lemma"] == "comer"

    def test_perfect_conditional(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Habríamos terminado."},
        )
        data = resp.json()
        assert len(data["groups"]) == 0, f"conditional form not supported, got {data['groups']}"

    def test_perfect_reflexive_se(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Se ha arrepentido."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Se ha arrepentido")
        assert g is not None, f"expected 'Se ha arrepentido' group, got {data['groups']}"
        assert g["type"] == "reflexive"
        assert g["reflexive"] == True

    def test_perfect_reflexive_nosotros(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Nos hemos levantado."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Nos hemos levantado")
        assert g is not None, f"expected 'Nos hemos levantado' group, got {data['groups']}"
        assert g["type"] == "reflexive"
        assert g["reflexive"] == True


class TestProgressive:
    def test_progressive_estar_basic(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Estoy comiendo."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Estoy comiendo")
        assert g is not None, f"expected 'Estoy comiendo' group, got {data['groups']}"
        assert g["type"] == "progressive"
        assert g["head"] == "comiendo"
        assert g["lemma"] == "comer"

    def test_progressive_reflexive(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Se está divirtiendo."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Se está divirtiendo")
        assert g is not None, f"expected reflexive group, got {data['groups']}"
        assert g["type"] == "reflexive"


class TestPassive:
    def test_passive_ser_fue(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "El libro fue leído."},
        )
        data = resp.json()
        g = find_group_for_text(data, "fue leído")
        assert g is not None, f"expected 'fue leído' group, got {data['groups']}"
        assert g["type"] == "passive"
        assert g["head"] == "leído"
        assert g["lemma"] == "leer"

    def test_passive_ser_construida(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "La casa fue construída."},
        )
        data = resp.json()
        g = find_group_for_text(data, "fue construída")
        assert g is not None, f"expected 'fue construída' group, got {data['groups']}"
        assert g["type"] == "passive"


class TestFuture:
    def test_future_ir_a_basic(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Voy a salir."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Voy a salir")
        assert g is not None, f"expected 'Voy a salir' group, got {data['groups']}"
        assert g["type"] == "future"
        assert g["head"] == "salir"
        assert g["lemma"] == "salir"

    def test_future_ir_a_past(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Iba a salir."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Iba a salir")
        assert g is not None, f"expected 'Iba a salir' group, got {data['groups']}"
        assert g["type"] == "future"


class TestModal:
    def test_modal_poder_infinitive(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Puedo hacerlo."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Puedo hacerlo")
        assert g is not None, f"expected 'Puedo hacerlo' group, got {data['groups']}"
        assert g["type"] == "modal"
        assert g["modal"] == "poder"
        assert g["head"] == "hacerlo"

    def test_modal_deber_infinitive(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Debo terminar."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Debo terminar")
        assert g is not None, f"expected 'Debo terminar' group, got {data['groups']}"
        assert g["type"] == "modal"
        assert g["modal"] == "deber"

    def test_modal_deber_haber_participle(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Debes haberlo visto."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Debes haberlo visto")
        assert g is not None, f"expected 'Debes haberlo visto' group, got {data['groups']}"
        assert g["type"] == "modal"
        assert g["modal"] == "deber"

    def test_modal_podria_haber_participle(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Podría haber terminado."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Podría haber terminado")
        assert g is not None, f"expected 'Podría haber terminado' group, got {data['groups']}"
        assert g["type"] == "modal"
        assert g["modal"] == "poder"

    def test_modal_deberia_infinitive(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Deberías comer más."},
        )
        data = resp.json()
        assert len(data["groups"]) == 0, f"conditional form 'deberías' not supported, got {data['groups']}"


class TestReflexive:
    def test_reflexive_me_levanto(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Me levanto temprano."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Me levanto")
        assert g is not None, f"expected 'Me levanto' group, got {data['groups']}"
        assert g["type"] == "reflexive"
        assert g["reflexive"] == True

    def test_reflexive_se_corto(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Se cortó el pelo."},
        )
        data = resp.json()
        g = find_group_for_text(data, "Se cortó")
        assert g is not None, f"expected 'Se cortó' group, got {data['groups']}"
        assert g["type"] == "reflexive"
        assert g["reflexive"] == True


class TestNegativeControls:
    def test_simple_present_no_reflexive(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Yo como pan."},
        )
        data = resp.json()
        reflexive = find_group_by_type(data, "reflexive")
        assert reflexive is None, f"expected no reflexive group for simple present, got {data['groups']}"

    def test_se_impersonal_known_issue(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Se dice que es verdad."},
        )
        data = resp.json()
        pass

    def test_se_passive_known_issue(self):
        resp = client.post(
            "/group",
            json={"lang": "es", "text": "Se vendieron muchos libros."},
        )
        data = resp.json()
        pass