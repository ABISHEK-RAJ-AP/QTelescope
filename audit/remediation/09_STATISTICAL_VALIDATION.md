# Statistics

No new ground-truth suite was run. The existing anomaly and drift tests still pass and still lock the current heuristic.

The detector still uses EWMA alpha 0.25 and the expanding standard deviation of the raw prefix, including the current point. It is not called a calibrated control chart.

Frequency spread versus the fleet median is labeled as spatial deviation. Temporal drift of one qubit was not implemented.
