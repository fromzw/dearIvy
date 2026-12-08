import json

import numpy as np
import pytest

from grader import baselines, data


def test_label_folding():
    assert data.FIVE_TO_THREE == {0: 2, 1: 0, 2: 1, 3: 0, 4: 0}


def test_overlap_score():
    assert baselines.overlap_score("plants make food by photosynthesis", "photosynthesis makes food") > 0.5
    assert baselines.overlap_score("plants make food", "the moon") == 0.0
    assert baselines.overlap_score("", "x") == 0.0


def test_thresholds_separate_clear_groups():
    s = np.array([0.05, 0.1, 0.5, 0.55, 0.9, 0.95])
    y = np.array([0, 0, 1, 1, 2, 2])
    lo, hi = baselines.tune_thresholds(s, y)
    assert (baselines.to_labels(s, lo, hi) == y).all()


def test_split_keeps_questions_whole():
    ex = [data.Example(f"q{i % 10}", "r", "a", 0) for i in range(100)]
    tr, va = data.split_by_question(ex, 0.2)
    assert {e.question for e in tr}.isdisjoint({e.question for e in va}) and len(tr) + len(va) == 100


def _tiny_model(path):
    from tokenizers import Tokenizer, models, pre_tokenizers
    from transformers import BertConfig, BertForSequenceClassification, PreTrainedTokenizerFast
    words = "question model answer student plants make food by photosynthesis the moon is cheese".split()
    vocab = {w: i for i, w in enumerate(["[PAD]", "[UNK]", "[CLS]", "[SEP]"] + words)}
    t = Tokenizer(models.WordLevel(vocab, unk_token="[UNK]"))
    t.pre_tokenizer = pre_tokenizers.Whitespace()
    from tokenizers.processors import TemplateProcessing
    t.post_processor = TemplateProcessing(single="[CLS] $A [SEP]", pair="[CLS] $A [SEP] $B:1 [SEP]:1",
                                          special_tokens=[("[CLS]", 2), ("[SEP]", 3)])
    tok = PreTrainedTokenizerFast(tokenizer_object=t, pad_token="[PAD]", unk_token="[UNK]",
                                  cls_token="[CLS]", sep_token="[SEP]")
    cfg = BertConfig(vocab_size=len(vocab), hidden_size=16, num_hidden_layers=1, num_attention_heads=2,
                     intermediate_size=32, max_position_embeddings=128, num_labels=3)
    BertForSequenceClassification(cfg).save_pretrained(path)
    tok.save_pretrained(path)


def test_end_to_end_training_on_a_tiny_offline_model(tmp_path):
    pytest.importorskip("transformers")
    _tiny_model(tmp_path / "base")
    rows = []
    for split, n in (("train", 60), ("test_uq", 12)):
        for i in range(n):
            lab = i % 3
            ans = ["the moon is cheese", "plants make food", "plants make food by photosynthesis"][lab]
            rows.append({"split": split, "source": f"toy/{split}", "question": f"question {i % 6}",
                         "reference_answer": "plants make food by photosynthesis", "student_answer": ans,
                         "label": {0: 1, 1: 2, 2: 0}[lab]})
    (tmp_path / "toy.jsonl").write_text("\n".join(json.dumps(r) for r in rows))
    from grader import train
    out = tmp_path / "out"
    train.main(["--data", str(tmp_path / "toy.jsonl"), "--base", str(tmp_path / "base"), "--out", str(out),
                "--epochs", "1", "--embedding-model", "", "--device", "cpu"])
    table = (out / "results.md").read_text()
    assert "Fine-tuned grader (ours)" in table and "Word overlap" in table
    from grader.model import Grader
    g = Grader.load(str(out / "grader_model"))
    s = g.scores([("q", "plants make food", "plants make food")])
    assert 0.0 <= s[0] <= 1.0
