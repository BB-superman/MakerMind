import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(sys.argv[1]) / "python"))
from lcapy import Circuit, s
from spicelib.utils.sweep_iterators import sweep_n

def calculate(pair):
    r, c = pair
    circuit = Circuit(f"R1 1 2 {r}\nC1 2 0 {c}")
    transfer = circuit.transfer(1, 0, 2, 0)
    tau = float(((1 / transfer - 1) / s).simplify().sympy)
    rise = tau * math.log(7 / 3)
    rng = random.Random(714)
    draws = sorted(rise * rng.uniform(.99, 1.01) * rng.uniform(.8, 1.2)
                   for _ in range(1000))
    return dict(rise=rise, factors=list(sweep_n(.8, 1.2, 3)),
                quantiles=[draws[i] for i in (49, 499, 949)])

print(json.dumps([calculate(pair) for pair in json.loads(sys.argv[2])]))
