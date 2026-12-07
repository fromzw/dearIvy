Test set: 200 unseen users (1575 used for training). Lower log loss and RMSE are better; higher AUC is better.

| Model | Log loss | RMSE (bins) | AUC | GRU (ours) better for | Wilcoxon p |
|---|---|---|---|---|---|
| GRU, unconstrained | 0.3069 | 0.0144 | 0.7915 | 90/200 | 0.374 |
| GRU (ours) | 0.3081 | 0.0115 | 0.7903 |  |  |
| FSRS-6 (default weights) | 0.3162 | 0.0100 | 0.7736 | 162/200 | <0.001 |
| FSRS-6 (fitted) | 0.3213 | 0.0107 | 0.7635 | 153/200 | <0.001 |
| BKT (fitted) | 0.3372 | 0.0370 | 0.7242 | 176/200 | <0.001 |
| BKT (report parameters) | 0.3642 | 0.0575 | 0.5811 | 190/200 | <0.001 |
| SM-2 | 0.4676 | 0.1378 | 0.6689 | 194/200 | <0.001 |
