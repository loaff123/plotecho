# PlotEcho

[Explore paired surveys · 在线体验](https://loaff123.github.io/plotecho/)

Across 24 plots near Portal, Arizona, observers recorded six target rodent species in July 2018 and seven in July 2019. Retain the same 12 plots in both surveys and **841,410 of the 2,704,156 possible subsets show a decrease**.

PlotEcho lets a monitoring team check how much a comparison depends on the particular plots retained. It counts each paired subset once, allows mandatory plots, and shows an actual subset behind each combination of shared, earlier-only and later-only counts. You can also compare subsets that include or omit each plot at the same effort.

[Study and limitations](REPORT.md) · [Data provenance](DATA.md) · [Acceptance plan](ACCEPTANCE.md) · [简体中文](#简体中文)

## One-command example

From the project directory, use Node.js 24. The CLI needs no network access or npm packages.

```sh
node cli.mjs demo
```

[Expected output](evidence/demo.json) for P476-P487, with no mandatory plots

| Plots kept | Decrease | Tie | Increase |
|---:|---:|---:|---:|
| 12 | 841,410 | 977,490 | 885,256 |
| 22 | 3 | 60 | 213 |
| 23 | 0 | 3 | 21 |
| 24 | 0 | 0 | 1 |

### Explore the data

1. Select **Test one plot missing**. Omitting P08, P16 or P23 individually turns the increase into a tie. Try requiring one of them in the plot grid.
2. Return to 12 plots and reset pins. Select **Decrease**, inspect the earlier-only and later-only codes and check the highlighted plots against the observation table. Pattern counts describe groups of subsets. The displayed species belong to one example.
3. Compare November 2017 with November 2018 (P468-P480). In that case more than 93% of 12-plot subsets agree with the recorded decrease. Adjust Agreement to test the smallest size that meets the threshold **at every size from there through the full panel**.

For offline use, serve the eight static assets on loopback with Python 3.12 and open [the local app](http://127.0.0.1:8000/plotecho/) in a current browser. Use the slider with arrow keys or select a column. Local file imports run in a worker. The hosted page needs an initial connection.

```sh
python3 -B release.py --site demo-web/plotecho
python3 -m http.server 8000 -b 127.0.0.1 -d demo-web
```

## Use your own panel

```csv
plot,fixed,earlier,later
P01,0,A B,A
P02,1,-,B C
P03,0,C,B C
```

Use the exact header, UTF-8, LF or CRLF, plain fields and single spaces between codes. Each ID matches `[A-Za-z0-9][A-Za-z0-9_.-]{0,29}`. Keep leading zeros and case. One unique plot per row. List each taxon once per visit. Set fixed to 1 to include the plot at every eligible size, or 0 to leave it optional.

**A dash means surveyed with zero detections.** Exclude a plot entirely if either visit was missed. Blank lists are rejected. NA is a real species code in this dataset. Use distinct anonymous plot IDs, avoid sensitive locations, and keep dates and protocols with your records.

```sh
node cli.mjs run examples/mirror.csv result
node cli.mjs check examples/mirror.csv result
node cli.mjs sample P468-P480 november
```

Supply a fresh directory or omit it for a summary. Keep the original input for verification. Check recomputes and byte-compares the five expected files. An error exits with code 2.

| File | Contents |
|---|---|
| panel.csv | Input, including pins, for replay |
| curve.csv | Counts at each effort, empty unions and mean Jaccard distance |
| joint.csv | Count of subsets per joint outcome and one matching set of plot IDs |
| sensitivity.csv | Agreement numerators and denominators with and without each optional plot |
| report.json | Full distribution, witnesses, inclusion counts and work statistics |

Counts in JSON are decimal strings. Import CSV identifiers and large counts as text to preserve them. The exports describe the entire curve and omit file names and dates. Save the five together with your survey metadata.

## Limits and verification

The input cap is 800,000 bytes, 96 plots and 128 distinct taxa. Dense overlaps can exceed the state limit well below those bounds. A refusal returns no partial estimate. The examples mix experimental treatments. Uniform subset frequencies describe **recorded detections**. They do not establish population trends, extinction, treatment effects or a safe future sample size.

The [report](REPORT.md#reproduction) includes tests, timing, negative controls and exact reproduction commands. The reference data adapt the [Portal Project](https://doi.org/10.5281/zenodo.1215988), Weecology, CC0 1.0. See [selection details](DATA.md). No separate software licence is granted.

## 简体中文

美国亚利桑那州 Portal 项目的 24 块样地中，2018 年 7 月记录到 6 种目标啮齿动物，次年同月记录到 7 种。若两期都只保留同样的 12 块，2,704,156 种组合中有 841,410 种显示减少。

PlotEcho 按保留样地数量精确统计增加、持平和减少的组合数。每类结果都能查看一个符合计数的实际样地组合。也能固定必须保留的样地，对比包含或不包含某块样地时与全部样地结果的一致率。

用 Node.js 24 在项目目录运行 `node cli.mjs demo` 即可离线复现。按英文部分的两条 Python 命令可启动本机网页，右上角可切换语言。点击“查看少一块样地时的结果”，分别少查 P08、P16、P23 都会使增加变为持平。再看 2017 年 11 月与 2018 年 11 月的对照。可点击柱形图或用方向键调整滑块。

输入按上方 CSV 示例填写。一块样地一行，fixed 为 1 时必选，同一期物种去重并用单个空格分隔。编码区分大小写，NA 是有效编码。已调查但没有记录填减号。任一期未调查就排除整行。上限为 800,000 字节、96 块样地和 128 种，复杂的重叠记录可能触及计算上限。

用 `node cli.mjs run examples/mirror.csv result` 导出结果，再运行 `node cli.mjs check examples/mirror.csv result` 逐字节复核。请一并保留输入、曲线、联合计数、敏感性表、完整报告和原始调查日期。大整数以文本导入。

一致率只描述从既有配对记录中等概率保留样地的结果。示例含不同实验处理，不能据此断定种群增减、物种灭绝或未来调查需要多少样地。详见[技术报告](REPORT.md)和[数据说明](DATA.md)。Portal 数据按 CC0 1.0 提供，软件未另授许可。
