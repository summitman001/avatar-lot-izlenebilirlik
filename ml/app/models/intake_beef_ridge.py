"""Dana hayvan girisi modelleri. Kuzudakiyle ayni iskelet (intake_ridge), ayri veri ve hedefler.

- intake_beef_ridge: kemikli karkas -> on parcanin orani (kemik_fire dahil)
- intake_beef_boneless_ridge: kemiksiz karkas -> dokuz et parcasinin orani
- dressing_beef_ridge: canli kg -> randiman

Iki parca modeli ayni hayvanlardan egitilir; kemiksizde hedef, parcanin toplam ete oranidir.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from ..datasets import BEEF_MEAT_PARTS, BEEF_PARTS
from .base import DRESSING_BEEF, INTAKE_CUTTING_BEEF, ModelInfo
from .intake_ridge import DressingRidge, _floats, _IntakeRidge


class IntakeCuttingBeefRidge(_IntakeRidge):
    info = ModelInfo(INTAKE_CUTTING_BEEF, "intake_beef_ridge", "1.0.0", False)
    weight_column = "carcass_kg"
    targets = tuple(BEEF_PARTS)

    def target_matrix(self, df: pd.DataFrame) -> np.ndarray:
        kg = np.column_stack([_floats(df, f"{p}_kg") for p in self.targets])
        return kg / _floats(df, "carcass_kg").reshape(-1, 1)


class IntakeCuttingBeefBonelessRidge(_IntakeRidge):
    info = ModelInfo(INTAKE_CUTTING_BEEF, "intake_beef_boneless_ridge", "1.0.0", False)
    weight_column = "carcass_kg"
    targets = tuple(BEEF_MEAT_PARTS)

    def target_matrix(self, df: pd.DataFrame) -> np.ndarray:
        kg = np.column_stack([_floats(df, f"{p}_kg") for p in self.targets])
        return kg / kg.sum(axis=1, keepdims=True)


class DressingBeefRidge(DressingRidge):
    info = ModelInfo(DRESSING_BEEF, "dressing_beef_ridge", "1.0.0", False)
