# Portal survey examples

The 16 comparisons in [portal.json](examples/portal.json) describe recorded target rodent species on the same 24 plots near Portal, Arizona. They use observations from 25 distinct censuses in 2016–2019. The 600 plot visits contain 1,229 distinct detections at the species × plot × census level, covering 18 species. At 54 visits there were no qualifying detections. Empty lists preserve these visits.

## Source and rights

Derived from the [Portal Project data](https://doi.org/10.5281/zenodo.1215988) maintained by the Weecology team, [CC0 1.0](https://github.com/weecology/PortalData/blob/a72d6f619059a2eec380a3888480eb7bf708cd4b/LICENSE). See the [living data paper](https://doi.org/10.1101/332783), [field methods](https://github.com/weecology/PortalData/blob/a72d6f619059a2eec380a3888480eb7bf708cd4b/SiteandMethods/Methods.md) and [rodent data dictionary](https://github.com/weecology/PortalData/tree/a72d6f619059a2eec380a3888480eb7bf708cd4b/Rodents). PlotEcho retains period numbers, year and month, plot labels and species codes. Plot P01 corresponds to field plot 1. No individual IDs, tags, coordinates, body measurements or raw survey files are distributed.

## Selection and conversion

1. Group trapping records by positive period number. Require all plots 1–24, one record per plot, a single calendar month, and sampled = 1, effort = 49 and qcflag = 1 everywhere. A calendar month may contain two censuses. Retain year-months with exactly one qualifying period. Pair the same month in consecutive years within the window. This yields 22 candidate comparisons.
2. Match animal records to each period and plot, checking dates and requiring an entry for every survey. Exclude the entire comparison if either census has unresolved target codes, a blank species outside explicit no-animal rows, or unsupported field flags. Periods 461, 463 and 483 have unresolved records. Period 479 carries note 6 for open gates. These exclusions affect six comparisons. Accepted note1 values are blank, 1, 2, 3, 13, 16 and 17. They allow such cases as missing measurements, uncertain stake within a known plot and identification based on tags. The dictionary explains the original codes.
3. In each plot and period keep the set of unique codes with rodent = 1, censustarget = 1 and unidentified = 0. Ignore non-target animals. The literal code **NA** denotes *Neotoma albigula*. Preserve it when importing into software that treats NA as a missing value.
4. Each panel row contains sorted distinct codes from the earlier census in `a` and the later one in `b`. The [audit record](evidence/source.json) gives the SHA-256 digests, selections and full-panel shared, earlier-only and later-only counts.

## Interpretation

The four-year window provides manageable historical examples with repeated months and varying richness. It was chosen after examining availability. Some comparisons reuse a period, so the panels are statistically dependent. The plots include experimental manipulations and controls. Uniformly retaining plots can change their treatment mix. Matching plots and months preserves some comparability, but dates, detectability and environmental conditions still vary. A code recorded only later may have gone undetected earlier. The examples cannot establish colonization, extinction, population change or treatment effects.

## Rebuild

Run from the source directory with Python 3.12. The offline check compares the derived data with the saved checksums and pooled counts, including consistency of reused periods.

```sh
python3 -I -B prepare.py --check
```

For a full independent download, use an unused output directory. The script reads the four public CSVs into memory and verifies their exact bytes before parsing.

```sh
python3 -I -B prepare.py --out rebuilt
cmp examples/portal.json rebuilt/examples/portal.json
cmp evidence/source.json rebuilt/evidence/source.json
```

Alternatively add `--raw DIRECTORY` to the rebuild command to supply the original CSVs listed in the audit record. Preserve original line endings for checksum verification.
