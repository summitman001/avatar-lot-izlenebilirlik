"""Split conformal icin sonlu ornek duzeltmeli kantil."""
from __future__ import annotations

from decimal import ROUND_CEILING, Decimal

import numpy as np


def finite_sample_quantile(abs_errors: np.ndarray, coverage: Decimal) -> float:
    """Sirali mutlak hatalarin ceil((n+1)*coverage)'inci degeri.

    Sira Decimal ile hesaplanir: float carpimda tam sayi sinirinda bir fazla siraya kayilabilir.
    """
    errors = np.sort(np.asarray(abs_errors, dtype=float))
    rank = int(((len(errors) + 1) * coverage).to_integral_value(rounding=ROUND_CEILING))
    if rank > len(errors):
        raise ValueError(f"{coverage} kapsama icin yetersiz hata sayisi: n={len(errors)}")
    return float(errors[rank - 1])
