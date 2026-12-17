from linekeep.content import CONTENT
from linekeep.features import features, hashed, DIM
from linekeep.filler import filler


def test_memory_aid_label_is_a_feature():
    assert "label_q" in features("Operation Can I use it?")
    assert "label_q" in features("Security - Does it work every time?")
    assert "label_q" not in features("What is a deadlock?")


def test_hashed_features_fit_the_model():
    assert all(0 <= i < DIM for i in hashed("Page 12 of 80"))


def test_data_has_every_subject_and_kind_of_filler():
    assert len(CONTENT) == 21 and all(len(v) >= 15 for v in CONTENT.values())
    assert {k for k, _ in filler(1000)} == {"aid", "layout", "furniture", "link", "admin", "classroom", "header", "rights", "scaffold", "short",
                                       "online", "greet", "nav", "place", "staff"}


def test_check_set_is_never_trained_on():
    from linekeep.unseen import UNSEEN_CONTENT, UNSEEN_FILLER
    from linekeep.holdout import HOLDOUT_CONTENT, HOLDOUT_FILLER
    trained = {line for lines in CONTENT.values() for line in lines} | {line for _, line in filler(5000, seed=1)}
    assert not trained & (set(UNSEEN_CONTENT) | set(UNSEEN_FILLER) | set(HOLDOUT_CONTENT) | set(HOLDOUT_FILLER))
