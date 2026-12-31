# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: 2026 Eduard Lych
PYTHON ?= python3
.PHONY: check plot

check:
	$(PYTHON) -B -m unittest -v verify check_slx test_steps test_benchmark
	$(PYTHON) -B sweep_report.py --check

plot:
	$(PYTHON) -B plot.py
	$(PYTHON) -B sweep_report.py
