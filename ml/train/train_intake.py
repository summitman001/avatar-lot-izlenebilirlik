"""Hayvan girisi modellerini TUM veriyle egitip diske kaydeder: python -m train.train_intake [--species lamb|beef]

Mevcut uretim/parcalama modellerine dokunmaz (onlar: python -m train.train_models).
Aralik yari genislikleri (residual_quantiles) CV hatalarindan hesaplanip metadata.json'a yazilir.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path

from app import datasets, model_store
from app.models.intake_beef_ridge import DressingBeefRidge, IntakeCuttingBeefBonelessRidge, IntakeCuttingBeefRidge
from app.models.intake_ridge import DressingRidge, IntakeCuttingRidge

from .intake_cv import cross_validate

MODELS = {
    "lamb": (
        (IntakeCuttingRidge, datasets.load_intake_cutting),
        (DressingRidge, datasets.load_dressing),
    ),
    "beef": (
        (IntakeCuttingBeefRidge, datasets.load_intake_cutting_beef),
        (IntakeCuttingBeefBonelessRidge, datasets.load_intake_cutting_beef),
        (DressingBeefRidge, datasets.load_dressing_beef),
    ),
}


def train_and_save(
    data_dir: Path | None = None, species: tuple[str, ...] = tuple(MODELS)
) -> dict[str, dict[str, object]]:
    meta: dict[str, dict[str, object]] = {}
    for model_cls, load in (entry for name in species for entry in MODELS[name]):
        df = load(data_dir)
        cv = cross_validate(model_cls, df)
        info = model_cls.info
        path = model_store.save(info.task, info.name, model_cls().fit(df))
        meta[f"{info.task}__{info.name}"] = {
            "task": info.task,
            "name": info.name,
            "version": info.version,
            "n_train": len(df),
            "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "path": path.name,
            "residual_quantiles": {name: round(q, 6) for name, q in cv.residual_quantiles.items()},
        }
        for name in model_cls.targets:
            print(
                f"{info.name} {name}: MAE={cv.mae[name]:.5f} (ortalama={cv.baseline_mae[name]:.5f}) "
                f"q={cv.residual_quantiles[name]:.5f} kapsama={cv.coverage[name]:.3f}"
            )
    return meta


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=None)
    parser.add_argument("--species", choices=list(MODELS), default=None, help="bos ise hepsi")
    args = parser.parse_args(argv)
    species = (args.species,) if args.species else tuple(MODELS)
    meta_path = model_store.update_metadata(train_and_save(args.data_dir, species))
    print(f"yazildi: {meta_path}")


if __name__ == "__main__":
    main()
