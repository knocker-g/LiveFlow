# R-DT source review

This directory records the five D27 module replacements and the two D28-A replacements for review by commit SHA. See composition.lock.json for the required D21 input, application order and bundle checksums. The pinned D21 artifact is required and is not distributed in this directory.

D28-A is PARTIAL_OFFLINE. The named READ budget wake race was reproduced locally. Native recovery latency, ordinary Port disconnect recovery, accumulated private CLAIM impact, C3 and C4 remain open. The timing diagnostic trial is excluded.

This directory is a review input. Use the product and release process separately. D10 HOLD / R5-D OPEN / Stage B GATED.

## D28-AB1 checkpoint

The four pinned modules implement the reviewed C3 clean-child and C4 authenticated epoch-2 closure changes.
Focused offline qualification includes ordinary closure, the existing epoch-1 and R7 paths, and the specified navigation, ACK and accounting controls.
Native recovery and a self-contained clean checkout remain unqualified. The historical end-to-end integration fixtures are outside this checkpoint.

### Reproduce from the pinned D21 input

Obtain the exact 13-file D21 artifact separately. Use its directory as the final argument.
The scripts use Node.js built-ins and, for the ledger test, the existing F1-I IndexedDB fixture. They emit no artifact.

    node dev/rdt-integration/test/compose.cjs <fixed-D21-directory>
    node dev/rdt-integration/test/closure-ledger.cjs <fixed-D21-directory>
    node dev/rdt-integration/test/port-wake.cjs <fixed-D21-directory>

The composer verifies the full D21 inventory digest from composition.lock.json, then applies D27, D28-A and D28-AB1 in order.
It checks each replacement module, the four D28-AB1 predecessor bodies, and each intermediate bundle digest.

| D28-AB1 bundle | SHA256 |
|---|---|
| content | ca22f0bdbb146d188133ac5d3079de8ef40f7abdccb9fc1cecc76051bf49dc75 |
| worker | c38d1e0efe2431cbf14f26e2a7a1f2f63b5e451aaf7734dd4ab7f750d986998c |

Source SHA256 values and predecessor hashes are in composition.lock.json. No generated extension is stored here.
