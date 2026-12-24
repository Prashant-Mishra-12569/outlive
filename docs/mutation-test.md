# Do our tests notice bugs?

We used [cargo-mutants](https://mutants.rs) 27.1.0 on 23 December 2026. It
breaks the contracts in small ways, one at a time, and runs the tests each time.
If the tests still pass, they missed a bug.

| Contract | Breakages tried | Noticed by the tests | Missed |
|---|---|---|---|
| Rescue | 32 | 32 | 0 |
| Exit | 28 | 28 | 0 |
| Sample app | 24 | 24 | 0 |
| **All** | **84** | **84** | **0** |

The tool made 98 changes. Fourteen of them do not compile, so they cannot be
tested and are not counted. No test ran out of time.

This shows that the tests react to small mistakes in the code. It does not
replace a security audit, and no audit was done.

## Run it again

    cargo install cargo-mutants --version 27.1.0 --locked
    cargo mutants -p outlive-exit -p outlive-sample-app -j 3
    cargo mutants -p outlive-rescue -j 2

The first took 13 minutes on a laptop, and the second 18. On Windows, run it in a fresh clone without
`node_modules`, because the tool cannot copy the links inside that folder.
