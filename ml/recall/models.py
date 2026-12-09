"""Recall models. Every model maps a batch of review sequences to p[B, T]:
the predicted probability that review i is a recall, using only reviews
0..i-1 and the gap t[:, i]. Index 0 has no prediction and is never scored.
"""
from __future__ import annotations

import math

import torch
from torch import nn

from fsrs.scheduler import DEFAULT_PARAMETERS, LOWER_BOUNDS_PARAMETERS, UPPER_BOUNDS_PARAMETERS

EPS = 1e-4


def _clip(p: torch.Tensor) -> torch.Tensor:
    return p.clamp(EPS, 1 - EPS)


class Average(nn.Module):
    """Predicts the same recall rate for every review (sanity baseline)."""

    name = "AVG"

    def __init__(self):
        super().__init__()
        self.logit = nn.Parameter(torch.tensor(2.0))

    def forward(self, t, r):
        return _clip(torch.sigmoid(self.logit).expand_as(t))


class SM2(nn.Module):
    """SuperMemo-2 (Wozniak, 1990). Has no probability, so recall is taken as
    0.9 ** (t / interval), i.e. 90% recall when the card is due."""

    name = "SM-2"
    QUALITY = torch.tensor([0.0, 1.0, 3.0, 4.0, 5.0])  # rating 1-4 -> SM-2 quality

    def forward(self, t, r):
        B, T = t.shape
        q_all = self.QUALITY.to(t.device)[r]
        ef = torch.full((B,), 2.5, device=t.device)
        n = torch.zeros(B, device=t.device)
        interval = torch.ones(B, device=t.device)
        out = torch.full((B, T), 0.9, device=t.device)
        for i in range(T):
            if i > 0:
                out[:, i] = 0.9 ** (t[:, i] / interval)
            q = q_all[:, i]
            valid = r[:, i] > 0
            passed = q >= 3
            new_interval = torch.where(n == 0, torch.ones_like(interval),
                                       torch.where(n == 1, torch.full_like(interval, 6.0),
                                                   torch.round(interval * ef)))
            new_interval = torch.where(passed, new_interval, torch.ones_like(interval))
            new_n = torch.where(passed, n + 1, torch.zeros_like(n))
            new_ef = (ef + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)).clamp(min=1.3)
            interval = torch.where(valid, new_interval, interval)
            n = torch.where(valid, new_n, n)
            ef = torch.where(valid, new_ef, ef)
        return _clip(out)


class HLR(nn.Module):
    """Half-life regression (Settles & Meeder, 2016): p = 2^(-t / h),
    h = 2^(a + b*sqrt(1+right) + c*sqrt(1+wrong))."""

    name = "HLR"

    def __init__(self):
        super().__init__()
        self.theta = nn.Parameter(torch.tensor([0.0, 1.0, -0.5]))

    def forward(self, t, r):
        valid = (r > 0).float()
        right = torch.cumsum((r > 1).float() * valid, dim=1)
        wrong = torch.cumsum((r == 1).float() * valid, dim=1)
        # counts before review i
        right = torch.nn.functional.pad(right[:, :-1], (1, 0))
        wrong = torch.nn.functional.pad(wrong[:, :-1], (1, 0))
        a, b, c = self.theta
        log2h = (a + b * torch.sqrt(1 + right) + c * torch.sqrt(1 + wrong)).clamp(-10, 16)
        return _clip(torch.pow(2.0, -t / torch.pow(2.0, log2h)))


class BKT(nn.Module):
    """Bayesian Knowledge Tracing applied per card, with Hard/Good/Easy as a
    correct observation (Table 4.13). It has no notion of time, so it
    cannot model forgetting. Starts from the report's parameters (Table 4.14)."""

    name = "BKT"

    def __init__(self, p_l0=0.30, p_t=0.15, p_g=0.20, p_s=0.10):
        super().__init__()
        logit = lambda p: math.log(p / (1 - p))
        self.raw = nn.Parameter(torch.tensor([logit(p_l0), logit(p_t), logit(p_g), logit(p_s)]))

    def forward(self, t, r):
        l0, pt, g, s = torch.sigmoid(self.raw).clamp(1e-4, 1 - 1e-4)
        B, T = t.shape
        L = l0.expand(B).clone()
        outs = [torch.full((B,), 0.5, device=t.device)]
        for i in range(T):
            if i > 0:
                outs.append(L * (1 - s) + (1 - L) * g)
            correct = r[:, i] > 1
            post_c = L * (1 - s) / (L * (1 - s) + (1 - L) * g + 1e-8)
            post_w = L * s / (L * s + (1 - L) * (1 - g) + 1e-8)
            post = torch.where(correct, post_c, post_w)
            new_L = (post + (1 - post) * pt).clamp(0, 1)
            L = torch.where(r[:, i] > 0, new_L, L)
        return _clip(torch.stack(outs, dim=1))


class FSRS6(nn.Module):
    """FSRS-6 at day level, matching py-fsrs 6.x (Open Spaced Repetition).
    Same-day reviews use the short-term stability formula. Starts from the
    default weights; training gives the 'optimised' weights."""

    name = "FSRS-6"

    def __init__(self, weights=DEFAULT_PARAMETERS):
        super().__init__()
        self.w = nn.Parameter(torch.tensor(list(weights), dtype=torch.float32))
        self.register_buffer("lo", torch.tensor(LOWER_BOUNDS_PARAMETERS, dtype=torch.float32))
        self.register_buffer("hi", torch.tensor(UPPER_BOUNDS_PARAMETERS, dtype=torch.float32))

    def clamp_(self):
        with torch.no_grad():
            self.w.copy_(torch.max(torch.min(self.w, self.hi), self.lo))

    def forward(self, t, r):
        w = self.w
        decay = w[20]
        factor = 0.9 ** (-1 / decay) - 1
        B, T = t.shape
        r0 = r[:, 0].clamp(min=1)
        S = w[:4][r0 - 1].clamp(min=0.001)
        init_d = lambda g: w[4] - torch.exp(w[5] * (g - 1)) + 1
        D = init_d(r0.float()).clamp(1, 10)
        d_easy = init_d(torch.tensor(4.0, device=t.device))
        outs = [torch.full((B,), 0.9, device=t.device)]
        for i in range(1, T):
            ti, gi = t[:, i], r[:, i]
            R = (1 + factor * ti / S) ** (-decay)
            outs.append(R)
            g = gi.float().clamp(min=1)
            # long-term recall / forget
            hard = torch.where(gi == 2, w[15], torch.ones_like(S))
            easy = torch.where(gi == 4, w[16], torch.ones_like(S))
            s_recall = S * (1 + torch.exp(w[8]) * (11 - D) * S ** (-w[9])
                            * (torch.exp((1 - R) * w[10]) - 1) * hard * easy)
            s_forget = torch.minimum(
                w[11] * D ** (-w[12]) * ((S + 1) ** w[13] - 1) * torch.exp((1 - R) * w[14]),
                S / torch.exp(w[17] * w[18]),
            )
            s_long = torch.where(gi == 1, s_forget, s_recall)
            # same-day
            inc = torch.exp(w[17] * (g - 3 + w[18])) * S ** (-w[19])
            inc = torch.where(gi >= 2, inc.clamp(min=1.0), inc)
            s_short = S * inc
            new_S = torch.where(ti < 1, s_short, s_long).clamp(min=0.001)
            delta = -w[6] * (g - 3)
            new_D = (w[7] * d_easy + (1 - w[7]) * (D + (10 - D) * delta / 9)).clamp(1, 10)
            valid = gi > 0
            S = torch.where(valid, new_S, S)
            D = torch.where(valid, new_D, D)
        return _clip(torch.stack(outs, dim=1))


class GRURecall(nn.Module):
    """DearIvy's recall model.

    A GRU reads each review as [log(1 + gap in days), one-hot rating]. After
    review i-1 its hidden state h gives the recall probability for review i
    after a gap of t days. Three heads are compared:

    "monotone" (ours): p = sigmoid(a(h) - b(h) * log(1 + t)),  b(h) > 0.
        Recall always falls as the gap grows, the shape of the curve is
        learned per card, and the interval for a target retention r has a
        closed form: t = exp((a - logit(r)) / b) - 1.
    "power": S = exp(s(h)), p = (1 + f t / S) ** (-d) with one learned decay
        d for everyone (the FSRS-style curve, kept as an ablation).
    "free": p = sigmoid(MLP([h, log(1 + t)])), no constraint on t
        (an ablation; recall may even rise with t, so its interval is only a
        bisection that assumes it falls).
    """

    NAMES = {"monotone": "GRU (ours)", "power": "GRU, power curve", "free": "GRU, unconstrained"}

    def __init__(self, hidden: int = 32, layers: int = 1, head: str = "monotone"):
        super().__init__()
        assert head in self.NAMES
        self.head_type = head
        self.hidden, self.layers = hidden, layers
        self.name = self.NAMES[head]
        self.gru = nn.GRU(5, hidden, num_layers=layers, batch_first=True)
        n_in = hidden + 1 if head == "free" else hidden
        n_out = 2 if head == "monotone" else 1
        self.head = nn.Sequential(nn.Linear(n_in, hidden), nn.ReLU(), nn.Linear(hidden, n_out))
        if head == "power":
            self.raw_decay = nn.Parameter(torch.tensor(-1.5))
        # Platt scaling fitted after training (monotone head): logit p -> scale * logit p + bias
        self.register_buffer("calib", torch.tensor([1.0, 0.0]))

    def set_calibration(self, scale: float, bias: float):
        assert scale > 0
        self.calib.copy_(torch.tensor([scale, bias]))

    @staticmethod
    def features(t, r):
        onehot = torch.nn.functional.one_hot(r.clamp(min=0), 5)[..., 1:].float()
        return torch.cat([torch.log1p(t).unsqueeze(-1), onehot], dim=-1)

    def decay(self):
        return torch.nn.functional.softplus(self.raw_decay) + 0.05

    def states(self, t, r):
        h, _ = self.gru(self.features(t, r))
        return h  # h[:, i] summarises reviews 0..i

    def curve_params(self, h):
        """monotone: (a, b); power: stability S."""
        out = self.head(h)
        if self.head_type == "monotone":
            s, c = self.calib[0], self.calib[1]
            return s * out[..., 0] + c, s * (torch.nn.functional.softplus(out[..., 1]) + 1e-3)
        return torch.exp(out.squeeze(-1).clamp(-7, 10.5))

    def recall(self, h, t):
        if self.head_type == "monotone":
            a, b = self.curve_params(h)
            return torch.sigmoid(a - b * torch.log1p(t))
        if self.head_type == "power":
            S = self.curve_params(h)
            d = self.decay()
            f = 0.9 ** (-1 / d) - 1
            return (1 + f * t / S) ** (-d)
        return torch.sigmoid(self.head(torch.cat([h, torch.log1p(t).unsqueeze(-1)], -1)).squeeze(-1))

    def forward(self, t, r):
        h = self.states(t, r)
        prev = torch.nn.functional.pad(h[:, :-1], (0, 0, 1, 0))  # state before review i
        return _clip(self.recall(prev, t))

    @torch.no_grad()
    def next_interval(self, t, r, retention: float = 0.9) -> torch.Tensor:
        """Days until predicted recall drops to `retention`, after the last review of each sequence."""
        h = self.states(t, r)
        last = (r > 0).sum(1) - 1
        h = h[torch.arange(len(last)), last]
        if self.head_type == "monotone":
            a, b = self.curve_params(h)
            logit = math.log(retention / (1 - retention))
            return (torch.exp((a - logit) / b) - 1).clamp(min=0.0, max=36500.0)
        if self.head_type == "power":
            S = self.curve_params(h)
            d = self.decay()
            f = 0.9 ** (-1 / d) - 1
            return S / f * (retention ** (-1 / d) - 1)
        lo, hi = torch.zeros(len(h)), torch.full((len(h),), 36500.0)
        for _ in range(60):  # bisection, assuming recall falls as the gap grows
            mid = (lo + hi) / 2
            above = self.recall(h, mid) > retention
            lo, hi = torch.where(above, mid, lo), torch.where(above, hi, mid)
        return (lo + hi) / 2
