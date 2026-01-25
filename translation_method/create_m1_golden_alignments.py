"""
Create correct golden alignments for M1 (Structure-Preserving) translations.

Manual alignments created by analyzing source-target token pairs.
Format: [src_idx, [tgt_indices]] for each source token.
"""

import json
from pathlib import Path

OUTPUT_DIR = Path(__file__).parent / "middle_translations"

# Manual alignments for each language
# Format: list of alignments for each sentence, where each alignment is [src_idx, [tgt_indices]]

M1_ALIGNMENTS = {
    "nl": [
        # 0: "We gingen eten in het restaurant." -> "We went to eat in the restaurant."
        [[0,[0]], [1,[1]], [2,[2,3]], [3,[4]], [4,[5]], [5,[6]]],

        # 1: "Serge had gereserveerd." -> "Serge had reserved."
        [[0,[0]], [1,[1]], [2,[2]]],

        # 2: "Dat doet hij altijd, reserveren." -> "That does he always, reserve."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]]],

        # 3: "Maar om eerlijk te zijn had ik geen flauw idee." -> "But to be honest I had no faint idea."
        # Maar->But, om->to, eerlijk->honest, te->to, zijn->be, had->had, ik->I, geen->no, flauw->faint, idee->idea
        [[0,[0]], [1,[1]], [2,[3]], [3,[1]], [4,[2]], [5,[5]], [6,[4]], [7,[6]], [8,[7]], [9,[8]]],

        # 4: "Misschien gebeurde er wel helemaal niets." -> "Maybe nothing happened at all."
        [[0,[0]], [1,[2]], [2,[]], [3,[]], [4,[3,4]], [5,[1]]],

        # 5: "Klonk dit geloofwaardig?" -> "Did this sound believable."
        [[0,[0,2]], [1,[1]], [2,[3]]],

        # 6: "Ze glimlachte en legde haar hand met de vingers gespreid plat op mijn borst."
        # -> "She smiled and laid her hand with fingers spread flat on my chest."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[]], [8,[7]], [9,[8]], [10,[9]], [11,[10]], [12,[11]], [13,[12]]],

        # 7: "Elk ongelukkig gezin is ongelukkig op zijn eigen wijze." -> "Each unhappy family is unhappy in its own way."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[7]], [8,[8]]],

        # 8: "Drie dagen zijn Claire en ik gebleven." -> "Three days are Claire and I stayed."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[6]]],

        # 9: "De rest van de tijd zaten we voornamelijk in de benauwde tuin."
        # -> "The rest of the time we sat mainly in the stifling garden."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[6]], [6,[5]], [7,[7]], [8,[8]], [9,[9]], [10,[10]], [11,[11]]],

        # 10: "Serge reserveert nooit drie maanden van tevoren." -> "Serge never reserves three months in advance."
        [[0,[0]], [1,[2]], [2,[1]], [3,[3]], [4,[4]], [5,[5]], [6,[6]]],

        # 11: "Er zijn restaurants die altijd een tafeltje vrijhouden voor mensen als Serge Lohman."
        # -> "There are restaurants that always keep a table free for people like Serge Lohman."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[6]], [6,[7]], [7,[5,8]], [8,[9]], [9,[10]], [10,[11]], [11,[12]], [12,[13]]],

        # 12: "Ik had alleen maar gevraagd of we elkaar nog zouden bellen."
        # -> "I had only asked if we would call each other again."
        [[0,[0]], [1,[1]], [2,[2]], [3,[]], [4,[3]], [5,[4]], [6,[5]], [7,[8,9]], [8,[10]], [9,[6]], [10,[7]]],

        # 13: "In gedachten moedigde ik haar aan." -> "In thought I encouraged her."
        [[0,[0]], [1,[1]], [2,[3]], [3,[2]], [4,[4]], [5,[3]]],

        # 14: "Het was bijna zichtbaar hoe ze de opmerking inslikte." -> "It was almost visible how she swallowed the remark."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[7]], [7,[8]], [8,[6]]],
    ],

    "de": [
        # 0: "Wir gingen im Restaurant essen." -> "We ate in the restaurant."
        [[0,[0]], [1,[1]], [2,[2,3]], [3,[4]], [4,[1]]],

        # 1: "Serge hatte reserviert." -> "Serge had reserved."
        [[0,[0]], [1,[1]], [2,[2]]],

        # 2: "Das macht er immer, reservieren." -> "That he always does, reserve."
        [[0,[0]], [1,[3]], [2,[1]], [3,[2]], [4,[4]]],

        # 3: "Aber um ehrlich zu sein hatte ich keine Ahnung." -> "But to be honest I had no idea."
        [[0,[0]], [1,[1]], [2,[3]], [3,[1]], [4,[2]], [5,[5]], [6,[4]], [7,[6]], [8,[7]]],

        # 4: "Vielleicht passierte gar nichts." -> "Maybe nothing happened at all."
        [[0,[0]], [1,[2]], [2,[3,4]], [3,[1]]],

        # 5: "Klang das glaubwürdig?" -> "Did that sound believable?"
        [[0,[0,2]], [1,[1]], [2,[3]]],

        # 6: "Sie lächelte und legte ihre Hand mit gespreizten Fingern flach auf meine Brust."
        # -> "She smiled and laid her hand with spread fingers flat on my chest."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[7]], [8,[8]], [9,[9]], [10,[10]], [11,[11]], [12,[12]]],

        # 7: "Jede unglückliche Familie ist auf ihre eigene Weise unglücklich."
        # -> "Every unhappy family is unhappy in its own way."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[5]], [5,[6]], [6,[7]], [7,[8]], [8,[4]]],

        # 8: "Drei Tage sind Claire und ich geblieben." -> "Three days Claire and I stayed."
        [[0,[0]], [1,[1]], [2,[]], [3,[2]], [4,[3]], [5,[4]], [6,[5]]],

        # 9: "Den Rest der Zeit saßen wir hauptsächlich im stickigen Garten."
        # -> "The rest of the time we sat mainly in the stifling garden."
        [[0,[0]], [1,[1]], [2,[2,3]], [3,[4]], [4,[6]], [5,[5]], [6,[7]], [7,[8,9]], [8,[10]], [9,[11]]],

        # 10: "Serge reserviert nie drei Monate im Voraus." -> "Serge never reserves three months in advance."
        [[0,[0]], [1,[2]], [2,[1]], [3,[3]], [4,[4]], [5,[5]], [6,[6]]],

        # 11: "Es gibt Restaurants, die immer einen Tisch für Leute wie Serge Lohman freihalten."
        # -> "There are restaurants that always keep a table free for people like Serge Lohman."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[6]], [6,[7]], [7,[9]], [8,[10]], [9,[11]], [10,[12]], [11,[13]], [12,[5,8]]],

        # 12: "Ich hatte nur gefragt, ob wir uns noch anrufen würden."
        # -> "I had only asked if we would call each other again."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[8,9]], [7,[10]], [8,[7]], [9,[6]]],

        # 13: "In Gedanken ermutigte ich sie." -> "In thoughts I encouraged her."
        [[0,[0]], [1,[1]], [2,[3]], [3,[2]], [4,[4]]],

        # 14: "Es war fast sichtbar, wie sie die Bemerkung hinunterschluckte."
        # -> "It was almost visible how she swallowed the remark."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[7]], [7,[8]], [8,[6]]],
    ],

    "it": [
        # 0: "Siamo andati a mangiare al ristorante." -> "We went to eat at the restaurant."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4,5]], [5,[6]]],

        # 1: "Serge aveva prenotato." -> "Serge had booked."
        [[0,[0]], [1,[1]], [2,[2]]],

        # 2: "Questo fa sempre lui, prenotare." -> "This always does he, book."
        [[0,[0]], [1,[2]], [2,[1]], [3,[3]], [4,[4]]],

        # 3: "Ma ad essere sincero non avevo idea." -> "But to be honest I had no idea."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[6]], [5,[4,5]], [6,[7]]],

        # 4: "Forse non succedeva proprio niente." -> "Maybe nothing was happening at all."
        [[0,[0]], [1,[]], [2,[2,3]], [3,[4,5]], [4,[1]]],

        # 5: "Suonava credibile?" -> "Did it sound credible?"
        [[0,[0,1,2]], [1,[3]]],

        # 6: "Lei sorrise e appoggiò la mano con le dita aperte piatta sul mio petto."
        # -> "She smiled and put the hand with open fingers flat on my chest."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[]], [8,[8]], [9,[7]], [10,[9]], [11,[10]], [12,[11]], [13,[12]]],

        # 7: "Ogni famiglia infelice è infelice a modo suo." -> "Every unhappy family is unhappy in its own way."
        [[0,[0]], [1,[2]], [2,[1]], [3,[3]], [4,[4]], [5,[5]], [6,[7,8]], [7,[6]]],

        # 8: "Claire ed io siamo rimasti tre giorni." -> "Claire and I stayed three days."
        [[0,[0]], [1,[1]], [2,[2]], [3,[]], [4,[3]], [5,[4]], [6,[5]]],

        # 9: "Il resto del tempo stavamo seduti principalmente nel giardino soffocante."
        # -> "The rest of the time we sat mainly in the suffocating garden."
        [[0,[0]], [1,[1]], [2,[2,3]], [3,[4]], [4,[5]], [5,[6]], [6,[7]], [7,[8,9]], [8,[11]], [9,[10]]],

        # 10: "Serge non prenota mai con tre mesi di anticipo." -> "Serge never books with three months of advance."
        [[0,[0]], [1,[]], [2,[2]], [3,[1]], [4,[3]], [5,[4]], [6,[5]], [7,[6]], [8,[7]]],

        # 11: "Ci sono ristoranti che tengono sempre un tavolo libero per gente come Serge Lohman."
        # -> "There are restaurants that always keep a table free for people like Serge Lohman."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[5]], [5,[4]], [6,[6]], [7,[7]], [8,[8]], [9,[9]], [10,[10]], [11,[11]], [12,[12]], [13,[13]]],

        # 12: "Avevo solo chiesto se ci saremmo ancora chiamati."
        # -> "I had only asked if we would still call each other."
        [[0,[0,1]], [1,[2]], [2,[3]], [3,[4]], [4,[5,9,10]], [5,[6]], [6,[7]], [7,[8]]],

        # 13: "Nei miei pensieri la incoraggiavo." -> "In my thoughts I encouraged her."
        [[0,[0]], [1,[1]], [2,[2]], [3,[5]], [4,[3,4]]],

        # 14: "Era quasi visibile come lei ingoiava il commento." -> "It was almost visible how she swallowed the comment."
        [[0,[0,1]], [1,[2]], [2,[3]], [3,[4]], [4,[5]], [5,[6]], [6,[7]], [7,[8]]],
    ],

    "es": [
        # 0: "Fuimos a comer al restaurante." -> "We went to eat at the restaurant."
        [[0,[0,1]], [1,[2]], [2,[3]], [3,[4,5]], [4,[6]]],

        # 1: "Serge había reservado." -> "Serge had reserved."
        [[0,[0]], [1,[1]], [2,[2]]],

        # 2: "Eso es lo que siempre hace él, reservar." -> "That is what he always does, reserve."
        [[0,[0]], [1,[1]], [2,[]], [3,[2]], [4,[4]], [5,[5]], [6,[3]], [7,[6]]],

        # 3: "Pero para ser sincero no tenía ni idea." -> "But to be sincere I had no idea."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[6]], [5,[4,5]], [6,[]], [7,[7]]],

        # 4: "Quizás no pasaba absolutamente nada." -> "Maybe nothing was happening absolutely."
        [[0,[0]], [1,[]], [2,[2,3]], [3,[4]], [4,[1]]],

        # 5: "¿Sonaba creíble?" -> "Did it sound credible?"
        [[0,[0,1,2]], [1,[3]]],

        # 6: "Ella sonrió y puso su mano plana sobre mi pecho con los dedos extendidos."
        # -> "She smiled and put her flat hand on my chest with her fingers extended."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[6]], [6,[5]], [7,[7]], [8,[8]], [9,[9]], [10,[10]], [11,[]], [12,[12]], [13,[13]]],

        # 7: "Cada familia infeliz es infeliz a su manera." -> "Each unhappy family is unhappy in its way."
        [[0,[0]], [1,[2]], [2,[1]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[7]]],

        # 8: "Claire y yo nos quedamos tres días." -> "Claire and I stayed three days."
        [[0,[0]], [1,[1]], [2,[2]], [3,[]], [4,[3]], [5,[4]], [6,[5]]],

        # 9: "El resto del tiempo estuvimos sentados principalmente en el jardín sofocante."
        # -> "The rest of the time we sat mainly in the stifling garden."
        [[0,[0]], [1,[1]], [2,[2,3]], [3,[4]], [4,[5]], [5,[6]], [6,[7]], [7,[8]], [8,[9]], [9,[11]], [10,[10]]],

        # 10: "Serge nunca reserva con tres meses de anticipación." -> "Serge never reserves with three months of anticipation."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[7]]],

        # 11: "Hay restaurantes que siempre guardan una mesa libre para gente como Serge Lohman."
        # -> "There are restaurants that always keep a free table for people like Serge Lohman."
        [[0,[0,1]], [1,[2]], [2,[3]], [3,[4]], [4,[5]], [5,[6]], [6,[8]], [7,[7]], [8,[9]], [9,[10]], [10,[11]], [11,[12]], [12,[13]]],

        # 12: "Solo había preguntado si nos llamaríamos todavía." -> "He had only asked if we would still call."
        [[0,[2]], [1,[0,1]], [2,[3]], [3,[4]], [4,[5]], [5,[6,8]], [6,[7]]],

        # 13: "En mis pensamientos la animaba." -> "In my thoughts I encouraged her."
        [[0,[0]], [1,[1]], [2,[2]], [3,[5]], [4,[3,4]]],

        # 14: "Era casi visible cómo ella se tragaba el comentario." -> "It was almost visible how she swallowed the comment."
        [[0,[0,1]], [1,[2]], [2,[3]], [3,[4]], [4,[5]], [5,[]], [6,[6]], [7,[7]], [8,[8]]],
    ],

    "fr": [
        # 0: "Nous sommes allés manger au restaurant." -> "We went to eat at the restaurant."
        [[0,[0]], [1,[]], [2,[1]], [3,[2,3]], [4,[4,5]], [5,[6]]],

        # 1: "Serge avait réservé." -> "Serge had reserved."
        [[0,[0]], [1,[1]], [2,[2]]],

        # 2: "C'est ce qu'il fait toujours, réserver." -> "That's what he always does, reserve."
        [[0,[0]], [1,[1]], [2,[2]], [3,[4]], [4,[3]], [5,[5]]],

        # 3: "Mais pour être honnête je n'avais aucune idée." -> "But to be honest I had no idea."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[7]]],

        # 4: "Peut-être ne se passait-il rien du tout." -> "Maybe nothing was happening at all."
        [[0,[0]], [1,[]], [2,[]], [3,[2,3]], [4,[1]], [5,[4]], [6,[5]]],

        # 5: "Cela sonnait-il crédible?" -> "Did that sound credible?"
        [[0,[1]], [1,[0,2]], [2,[3]]],

        # 6: "Elle sourit et posa sa main à plat sur ma poitrine avec les doigts écartés."
        # -> "She smiled and put her hand flat on my chest with her fingers spread."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4]], [5,[5]], [6,[]], [7,[6]], [8,[7]], [9,[8]], [10,[9]], [11,[10]], [12,[]], [13,[12]], [14,[13]]],

        # 7: "Chaque famille malheureuse est malheureuse à sa façon." -> "Each unhappy family is unhappy in its way."
        [[0,[0]], [1,[2]], [2,[1]], [3,[3]], [4,[4]], [5,[5]], [6,[6]], [7,[7]]],

        # 8: "Claire et moi sommes restés trois jours." -> "Claire and I stayed three days."
        [[0,[0]], [1,[1]], [2,[2]], [3,[]], [4,[3]], [5,[4]], [6,[5]]],

        # 9: "Le reste du temps nous étions assis principalement dans le jardin étouffant."
        # -> "The rest of the time we were sitting mainly in the stifling garden."
        [[0,[0]], [1,[1]], [2,[2,3]], [3,[4]], [4,[5]], [5,[6]], [6,[7]], [7,[8]], [8,[9]], [9,[10]], [10,[12]], [11,[11]]],

        # 10: "Serge ne réserve jamais trois mois à l'avance." -> "Serge never reserves three months in advance."
        [[0,[0]], [1,[]], [2,[2]], [3,[1]], [4,[3]], [5,[4]], [6,[5]], [7,[6]]],

        # 11: "Il y a des restaurants qui gardent toujours une table libre pour des gens comme Serge Lohman."
        # -> "There are restaurants that always keep a table free for people like Serge Lohman."
        [[0,[0]], [1,[]], [2,[1]], [3,[]], [4,[2]], [5,[3]], [6,[5]], [7,[4]], [8,[6]], [9,[7]], [10,[8]], [11,[9]], [12,[]], [13,[10]], [14,[11]], [15,[12]], [16,[13]]],

        # 12: "J'avais seulement demandé si nous nous appellerions encore."
        # -> "I had only asked if we would still call each other."
        [[0,[0,1]], [1,[2]], [2,[3]], [3,[4]], [4,[5]], [5,[9,10]], [6,[6,8]], [7,[7]]],

        # 13: "Dans mes pensées je l'encourageais." -> "In my thoughts I encouraged him."
        [[0,[0]], [1,[1]], [2,[2]], [3,[3]], [4,[4,5]]],

        # 14: "C'était presque visible comment elle avalait la remarque."
        # -> "It was almost visible how she swallowed the remark."
        [[0,[0,1]], [1,[2]], [2,[3]], [3,[4]], [4,[5]], [5,[6]], [6,[7]], [7,[8]]],
    ],
}


def update_m1_files():
    """Update M1 files with correct golden alignments."""
    for lang, alignments in M1_ALIGNMENTS.items():
        file_path = OUTPUT_DIR / f"middle_M1_{lang}_en.json"

        with open(file_path, "r", encoding="utf-8") as f:
            data = json.load(f)

        # Update alignments for each sentence
        for i, sent in enumerate(data["sentences"]):
            sent["golden_alignments"] = alignments[i]

        # Write back
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

        print(f"Updated {file_path.name}")


if __name__ == "__main__":
    update_m1_files()
    print("\nDone! M1 golden alignments updated.")
