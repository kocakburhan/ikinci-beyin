"""Arka plan işçisinin yüklediği modüller tek başına, temiz bir süreçte açılabilmeli."""

import re
import subprocess
import sys
from pathlib import Path

import pytest

COMPOSE = Path(__file__).resolve().parents[2] / "deploy/compose.yaml"
MODULLER = re.findall(r"--isleyici-modulu, ([\w.]+)", COMPOSE.read_text(encoding="utf-8"))


@pytest.mark.parametrize("modul", [*MODULLER, "beyin.ogrenme.haftalar", "beyin.ogrenme.konu"])
def test_modul_tek_basina_acilir(modul):
    sonuc = subprocess.run([sys.executable, "-c", f"import {modul}"], capture_output=True, text=True)
    assert sonuc.returncode == 0, sonuc.stderr[-800:]
