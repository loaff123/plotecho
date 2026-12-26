# How much does a pooled change depend on the plots?

## Scope and comparison

[Legendre (2019)](https://doi.org/10.1002/ece3.4984) studies temporal beta diversity at repeatedly surveyed sites and separates losses and gains. [vegan's specaccum](https://vegandevs.github.io/vegan/reference/specaccum.html) supports random and exact species accumulation curves. PlotEcho asks a different, complementary question. If both periods retain exactly the same subset of plots, how often does the **pooled** richness comparison agree with the full panel, and which observations support a counterexample? A team's interest in this audit is a use hypothesis. No user study or novelty claim is implied.

Use one presence set per visit. With a selected set of plots, pool all earlier lists into A and later lists into B. Count shared taxa C, earlier-only L and later-only G. The direction is the sign of G − L. A taxon may be shared even if it moved between plots. A tie need not imply identical species. Compute the mean of (L + G)/(C + L + G) across subsets with nonempty unions. Empty unions contribute ties to direction counts and have undefined distance. The arithmetic mean of distances generally differs from a ratio of pooled counts.

A subset is drawn uniformly from the observed panel subject to any pins. No exchangeability assumption about field conditions is needed to count subsets, but unequal omission probabilities would imply another distribution. Do not infer ecological effects from conditional counts or use them to select plots that confirm a preferred conclusion. PlotEcho has no detection model, abundance estimates, spatial blocking or treatment stratification. The 16 [historical comparisons](DATA.md) share some censuses. They are illustrative, not independent replicates. The July example was selected for its sensitivity.

## Method

The CLI and the module worker share input parsing, dynamic programming and serialization. The browser recomputes on changes to pins. Changing the slider only selects a row of the result. Inputs and exports remain in memory in the browser. The computational guard applies in both environments.

1. Pack the two incidence sets into bit masks. Union pinned observations immediately. Group optional plots by their identical pair of masks. Selecting j of m plots in a group adds the same observations for every positive j and has multiplicity C(m,j), where C denotes a binomial coefficient here.
2. Process one group at a time. After a step, finalize taxa absent from all remaining groups. Increment the three joint counts once for these taxa and remove their bits. Two prefixes with equal sample size, live masks and finalized counts have identical outcomes under every continuation. Add their integer multiplicities and retain one prefix as a witness. Induction over groups accounts for every subset exactly once. Ties in traversal affect example choice, not the final counts.
3. Choose the next group greedily to minimize the number of taxa occurring on both sides of the processing boundary. Break ties by fewer new taxa, then first plot ID. Results are independent of input order. Relabelling can affect runtime and whether a difficult instance is refused.
4. For each group carry a count of partial subsets containing one particular member. An old count is multiplied by C(m,j). For the newly processed group, a prefix with mass M contributes M × C(m−1,j−1) if j is positive. All members of the group have the same conditional count. Pack one integer per group in n-bit lanes. At fixed size each partial count is bounded by the number of subsets at that size, strictly below 2^n. Addition and multiplication by the transition weight therefore cannot carry into adjacent lanes.
5. Sum the marked counts for terminal states matching the full-panel direction. For f pinned plots, set h = k−f and u = n−f. Each optional plot appears in C(u−1,h−1) subsets and is absent from C(u−1,h). Omit this contrast when one side has no support. The UI orders plots by absolute difference between these two agreement fractions. At a given size the denominators are common, so integer cross products preserve the ordering.

For each size the engine checks total mass C(u,h) and recomputes three first moments by counting how many subsets avoid each taxon earlier, later or in both periods. For example, the earlier-only count for a taxon equals the number missing it later minus the number missing it in both. The sum of inclusion counts across optional plots must equal h times the agreement count. The agreement threshold scans backward from the full panel until the first failure. It uses integers even when displayed percentages round to the threshold. This is a finite-panel diagnostic, not a confidence interval.

The number of states can grow exponentially. Each stage generates at most m+1 transitions per incoming state. Costs also depend on mask width and the size of packed integers. Guardrails refuse over 80,000 states in a layer, 2,000,000 total transitions or 12,000 emitted bins. They are not memory or wall-clock guarantees. [Tests](verify.mjs) preserve a 32-plot overlap graph that is refused and a 30-plot case where naive ordering fails. Additional pins change the question.

## Results

* [July 2018 to July 2019](evidence/demo.json) has five shared, one earlier-only and two later-only species. At 12 plots, 32.7% of subsets show an increase, 36.1% tie and 31.1% decrease. Mean Jaccard distance is about 0.345. At 22 plots only three of 276 subsets show a decrease. At 23, three of 24 tie. An 80% threshold requires at least 23 plots for all higher efforts to pass. A 90% threshold requires all 24.
* At k = 12, including P11 yields 156,873 agreements out of 1,352,078. Omitting P11 yields 728,383 out of the same denominator. P11 holds the only earlier detection of DS. P23, with the only later observation of SH, has a gap in the opposite direction. These comparisons also change the choices available for the remaining plots.
* [Mirror](examples/mirror.csv) is a constructed case with unchanged plot lists. At k = 1 all four paired choices tie. Independent earlier and later draws produce 5 decreases, 6 ties and 5 increases in 16 ordered choices. Independent rarefaction answers a different question.
* [Exhaustive reference](benchmark.mjs) takes both branches for each plot without state merging and uses separate 16-bit taxon masks. All 268,435,440 nonempty paired subsets across 16 comparisons agree with the DP in all 23,724 joint bins. Every returned example was checked against its observed sets. Compared to plot-ID order, the greedy rule reduced peak states in 14 panels and raised them in two. Both passed the exhaustive comparison.
* A paired random baseline shuffles plots with Fisher–Yates and uses all prefixes. Seeds are 551032 plus the zero-based panel index. With 4,096 permutations per panel, mean absolute error across 1,152 sign fractions was 0.346 percentage points. The worst was 1.602 points. Eleven positive cells were estimated as zero. These are [one set of seeded observations](evidence/comparison.json), not a universal error bound.

### Timing and checks

Linux x64, AMD EPYC 9V74, Node 24.22.3. All three methods use the same inputs and a five-second ceiling per panel on one logical CPU. Execution order rotates. [Medians over 16 different panels](evidence/time.json) were 18.15 ms for the DP, 262.87 ms for exhaustive traversal and 13.11 ms for permutations. These are single measurements per panel with different output detail. DP produces witnesses and sensitivity counts. Permutations estimate direction only. The DP was slower than permutations at the median. Timing excludes file I/O and external verification. The [structured synthetic stress case](evidence/stress.json) with 96 plots, 17 taxa and eight repeated patterns took 44.5 ms with 45,568 KiB peak process RSS. C(96,48) is 6,435,067,013,866,298,908,421,603,100. Performance on this highly compressible input cannot predict performance on arbitrary data.

The independent [Python reference](oracle.py) uses set operations, integer combinations and rational distances. It checked 2,230 panels and 7,326 sample sizes, including 56 with no defined distance. Across 7,270 defined means the maximum absolute discrepancy was below 5 × 10⁻¹³. It rejected 21 damaged answers. A [separate check](inclusion.mjs) re-solved each panel with each plot required, verifying 8,832 contrasts in 384 runs. Small tests also enumerate all 128 pin sets on a seven-plot fixture. Process tests alter each export, reject malformed UTF-8 and replay a 765,049-byte input.

## Reproduction

Use Bash, [tested runtimes](runtime.lock), a clean directory and an allowed logical CPU in place of 0 if necessary. Exact comparison output goes to stdout, variable timings to stderr.

```bash
set -euo pipefail
python3 -I -B prepare.py --check
node --test verify.mjs
node cli.mjs demo july | cmp - evidence/demo.json
node cli.mjs check july/panel.csv july
python3 -I -B check-cli.py
python3 -I -B oracle.py | cmp - evidence/oracle.json
taskset -c 0 node inclusion.mjs | cmp - evidence/inclusion.json
taskset -c 0 node benchmark.mjs 2>timing.json | cmp - evidence/comparison.json
taskset -c 0 node benchmark.mjs --stress
python3 -I -B release.py PlotEcho.zip
```

[Data instructions](DATA.md) cover the optional pinned public download. For the optional Chromium test, put chromium on PATH and install the pinned test packages in a virtual environment. Use a new screenshot directory each time.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -B browser.py shots
```

The browser script checks the /plotecho/ subpath, English and Chinese, refresh, keyboard interaction, plot geometry, downloads, exact asset bytes and offline input handling at 1366, 390, 320 and 768 CSS pixels. It also exercises an over-limit panel and recovery. Viewport tests cover Chromium only. No physical devices, screen reader study or formal accessibility conformance audit.

Extract the archive, enter PlotEcho and run `sha256sum -c MANIFEST.sha256`. The builder uses an explicit allowlist and fixed timestamps. Rebuild with the same Python and compression library for byte identity.
