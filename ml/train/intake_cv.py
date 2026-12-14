"""Hayvan girisi modelleri icin 5 katli CV: hata, aralik kantili ve kapsama.

Egitim betigi (kantiller), testler ve rapor ayni fonksiyonu kullanir.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.conformal import finite_sample_quantile
from app.intake import INTAKE_COVERAGE

from .cv import kfold_folds


@dataclass(frozen=True)
class IntakeCvResult:
    residual_quantiles: dict[str, float]  # tum katman hatalarindan; servisin kullanacagi degerler
    coverage: dict[str, float]
    mae: dict[str, float]
    baseline_mae: dict[str, float]  # egitim katmaninin ortalama orani


def cross_validate(model_cls, df: pd.DataFrame, n_splits: int = 5) -> IntakeCvResult:
    errors, baseline_errors = [], []
    for fold in kfold_folds(df, n_splits=n_splits):
        model = model_cls().fit(fold.train)
        actual = model.target_matrix(fold.test)
        errors.append(np.abs(actual - model.predict_ratios(fold.test)))
        baseline_errors.append(np.abs(actual - model.target_matrix(fold.train).mean(axis=0)))

    # Kapsama, kantili hesaplayan hatalarla olculurse tanim geregi 0.80 cikar. Bu yuzden her
    # katman, yalniz DIGER katmanlarin hatalarindan hesaplanan kantille olculur.
    covered = []
    for k, fold_errors in enumerate(errors):
        others = np.vstack([e for i, e in enumerate(errors) if i != k])
        covered.append(fold_errors <= _quantiles(others))

    def named(values: np.ndarray) -> dict[str, float]:
        return {name: float(v) for name, v in zip(model_cls.targets, values)}

    pooled = np.vstack(errors)
    return IntakeCvResult(
        residual_quantiles=named(_quantiles(pooled)),
        coverage=named(np.vstack(covered).mean(axis=0)),
        mae=named(pooled.mean(axis=0)),
        baseline_mae=named(np.vstack(baseline_errors).mean(axis=0)),
    )


def _quantiles(abs_errors: np.ndarray) -> np.ndarray:
    return np.array([finite_sample_quantile(column, INTAKE_COVERAGE) for column in abs_errors.T])
