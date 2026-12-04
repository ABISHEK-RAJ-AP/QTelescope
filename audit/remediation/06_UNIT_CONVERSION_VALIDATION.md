# Unit conversion

Module: `app/core/unit_convert.py`. Unknown or missing units return None.

| Input | Unit | Result |
| --- | --- | --- |
| 97.0359885755 | us | 97.0359885755 µs |
| 0.0000970359885755 | s | 97.0359885755 µs |
| 6.8e-8 | s | 68 ns |
| 0.5 | ns | 0.5 ns |
| -0.3376 | GHz | -337.6 MHz |
| 97.0359885755 | missing | None |

`clamp_gate_duration_ns(0.5)` stays 0.5. Negative durations become None. The old `(0, 1) → ×1000` path is gone.

IBM parser uses these functions per property. A T1 value with `unit: us` is not multiplied by 1e6. A value with no unit is omitted and listed under `unknown_unit_fields`.
