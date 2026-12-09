from app.engines.answer_grader import OverlapGrader, grade_answer, load_grader
from app.engines.ratings import SelfRating as R

Q, A = "What do mitochondria produce?", "Mitochondria produce ATP for the cell"


def test_overlap_grader_scores():
    g = OverlapGrader()
    assert g.score(Q, A, "mitochondria produce ATP for the cell") == 1.0
    assert g.score(Q, A, "the moon") == 0.0
    assert 0 < g.score(Q, A, "they produce ATP") < 1


def test_grade_answer_gives_a_rating():
    g = OverlapGrader()
    assert grade_answer(g, Q, A, "the moon", 5).rating is R.AGAIN
    assert grade_answer(g, Q, A, "mitochondria produce ATP for the cell", 60).rating is R.GOOD


def test_falls_back_to_overlap_without_model_files(tmp_path):
    assert load_grader(tmp_path).name == "overlap"
    assert load_grader(None).name == "overlap"
