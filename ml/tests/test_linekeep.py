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
    assert len(CONTENT) == 13 and all(len(v) >= 15 for v in CONTENT.values())
    assert {k for k, _ in filler(200)} == {"aid", "layout", "furniture", "link"}
