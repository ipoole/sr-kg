# Chromium test parallelism

The worker-count comparison uses the same viewer source and test files for
each run. Run configurations one at a time from the repository root so they
do not compete for CPU or memory. Use `--dist=loadfile` for parallel runs to
keep each test file on one worker. Each worker has its own Chromium instance
and session-scoped viewer fixtures.

## Reproducing the benchmark

The sample covers graph algorithms, appearance, mobile and desktop fitting,
real reading content, homepage links, note placement, and voiced tutorials.
It includes 143 cases at commit `329bca4`.

```bash
tests=(
  tests/browser/test_appearance.py
  tests/browser/test_bottom_fold_controls.py
  tests/browser/test_graph_algorithms.py
  tests/browser/test_gr_reading_content.py
  tests/browser/test_homepage_macros.py
  tests/browser/test_tutorial_portability.py
  tests/browser/test_tutorial_voice_playback.py
  tests/browser/test_user_notes.py
  tests/browser/test_viewport_refit.py
)
conda run -n sr-kg pytest -q --durations=12 "${tests[@]}"
conda run -n sr-kg pytest -q --durations=12 -n 2 --dist=loadfile "${tests[@]}"
conda run -n sr-kg pytest -q --durations=12 -n 3 --dist=loadfile "${tests[@]}"
conda run -n sr-kg pytest -q --durations=12 -n 4 --dist=loadfile "${tests[@]}"
```

Compare wall time, test counts, failures and peak memory. The recorded
memory figures use proportional set size (PSS) sampled once a second for
pytest and its descendant processes, which apportions shared memory across
processes.

## Results

Measured on the project laptop on 4 December 2026 with eight logical CPUs
available and about 15 GiB of RAM. Parallel runs used pytest-xdist 3.8.0.

| Workers | Wall time | Peak PSS | Passed |
| ---: | ---: | ---: | ---: |
| 1 | 5m 55s | 765 MiB | 143 |
| 2 | 3m 25s | 1,286 MiB | 143 |
| 3 | 2m 29s | 1,729 MiB | 143 |
| 4 | 2m 42s | 2,143 MiB | 143 |

Three workers cut wall time by 58% on this sample and were the fastest
configuration measured. Individual files still run on a single worker, so
the gain depends on the mix of tests.

## Full suite verification

The first three-worker full run exposed a test-order dependency. The
tutorial-copy test kept its saved tutorial in IndexedDB in the shared
Chromium context. When the Google Drive tests followed on the same worker,
their mock provider unexpectedly received a tutorial upload. Running
the copying test immediately before a failing sync test reproduced the
problem in serial.

The tutorial-copy test now uses its own browser context. Both copy cases
and all 11 Google Drive cases passed when run together in that order.
After the fix, the three-worker run passed all 607 Chromium cases in
8m 22s wall time with a peak PSS of 2,219 MiB.

Use three workers on the project laptop for full runs. Keep the serial
command available for diagnosis and machines with fewer resources.
