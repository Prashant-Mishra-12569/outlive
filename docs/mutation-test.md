# Do our tests notice bugs?

We used [cargo-mutants](https://mutants.rs) 27.1.0 on 23 December 2026. It
breaks the contracts in small ways, one at a time, and runs the tests each time.
If the tests still pass, they missed a bug.

| Contract | Breakages tried | Noticed by the tests | Missed |
|---|---|---|---|
| Exit | 28 | 28 | 0 |
| Guides | 17 | 17 | 0 |
| Sample app | 24 | 24 | 0 |
| **All three** | **69** | **69** | **0** |

The tool made 74 changes. Five of them do not compile, so they cannot be
tested and are not counted. No test ran out of time.

This shows that the tests react to small mistakes in the code. It does not
replace a security audit, and no audit was done.

## Run it again

    cargo install cargo-mutants --version 27.1.0 --locked
    cargo mutants -p outlive-exit -p outlive-registry -p outlive-sample-app -j 3

It took 26 minutes on a laptop, in two runs. On Windows, run it in a fresh clone without
`node_modules`, because the tool cannot copy the links inside that folder.
