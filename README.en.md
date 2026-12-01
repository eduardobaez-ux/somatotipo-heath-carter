# Heath–Carter Somatotype

*Versión en español: [README.md](README.md)*

Open-source web application to **calculate, visualise and compare the Heath–Carter anthropometric somatotype** for individuals and large samples. It is written in dependency-free HTML, CSS and JavaScript. All data are processed **locally in the browser**; nothing is sent to a server.

**Live demo:** https://eduardobaez-ux.github.io/somatotipo-heath-carter/ (nothing to install; data are processed in the browser and never sent to a server).

## Features
- **Data entry**
  - Form with units, validation and live somatotype; "Save and add another" keeps group and date.
  - Import of the template (raw measurements) and of **SOMATOTYPE output** (`.xlsx`, `.csv`, exported `.txt` or `.soma`; processed data with or without measurements) with preview, per-row errors and four duplicate classes (never removed automatically).
  - Local `.somaproj` projects that keep original measurements, filters, styles and languages. IndexedDB storage.
- **Calculation**
  - Carter (2002) decimal equations in double precision, with review flags.
  - 13-category classification with documented rule precedence.
- **Project data:** date of birth with decimal age per visit; project-specific fields (list, text or number, per athlete or per assessment) with football and BJJ examples; combined filters, grouping by field and cross tables; configurable Excel master template with dictionary and drop-down lists.
- **Somatocharts**
  - Optional statistics: mean somatotype next to each mean and SAM in the legend; SANOVA and chi-square in a separate caption text, ready to copy.
  - 2D (Reuleaux outline, metric plane, exact boundaries of the 13 zones) and 3D (equal scale, rotate, zoom, pick).
  - Shared filters across both views; performance tested with 50,000 assessments.
- **Per-group style:** six symbols, solid or hollow fill, fill and outline colours, size, stroke width, mean marker and greyscale preview.
- **Master table:** compares groups, positions or both in one article table (mean ± SD, * and letters for differences, F, p, η², with SANOVA and chi-square in the footnote).
- **Group comparison:** one assessment per athlete under an explicit rule; n, mean ± SD, SAM, SAV, SAD matrix, SANOVA (Carter or Cressie df), ANOVA, dispersion test and Holm-adjusted pairs.
- **Categories:** 13-row table, 100% stacked bars, a somatochart with the 13 zones shaded by frequency (whole sample, one group or one panel per group), chi-square with Cramér's V and seeded Monte Carlo p, and zone selection on the chart.
- **Dispersion circles:** shaded intersection; overlap against explicitly named denominators.
- **Full descriptive statistics:** median, mean, SD and range of the components, SAD, HWR, age and the 10 measurements, for the whole sample or one group (like the SOMATOTYPE "Describe" report).
- **Athlete versus their group:** each variable's value with the median, mean and SD of their group (or the whole sample, without the athlete), z-score and percentile.
- **Follow-up:** 2D/3D trajectories, height, mass and HWR per visit, per-visit changes, migratory distance, net SAD and transition matrix.
- **Composite figure:** builds multi-panel figures (A, B, C…) from all-data somatocharts, means-only somatocharts and per-group category distributions (% and n outside the outline), with templates, a shared legend and caption text. Each somatochart panel sets its own mean label and whether it shows dispersion circles and their intersection; groups can be renamed for the figure only (for example, in Spanish).
- **Manuscripts**
  - Three-line tables as DOCX, XLSX and CSV.
  - SVG figures, plus PNG or TIFF at 300 or 600 dpi with print width in cm and embedded resolution.
  - "Export for manuscript": ZIP with a methods note and a reproducibility manifest.
- **Languages:** interface and export languages are chosen separately, Spanish or US English, with locale-aware number and date formats.

## Usage
The app uses ES modules, so it needs a static server. For example:

```bash
python3 tools/serve.py 8765
```

Then open http://127.0.0.1:8765/. To install it with an icon on Linux: extract the ZIP and run `bash tools/instalar_linux.sh` (Python 3 only). Launchers that start the server and open the browser are also included: `tools/abrir_somatotipo.sh` on Linux (`--stop` stops it) and `tools/abrir_somatotipo.bat` on Windows; the icon is in `assets/` (PNG and ICO). It also works on GitHub Pages or any static host, with no build step.

To get started, the **Data** tab has the **templates** (`templates/plantilla_somatotipo.csv` and `.xlsx`, with a bilingual dictionary) and a **synthetic example**.

## Data format
One row per assessment: `athlete_id`, `group`, `date` (ISO), `visit`, optional `position` and the 10 measurements.

| Measurements | Unit |
|---|---|
| `height_cm` | cm |
| `mass_kg` | kg |
| `triceps_mm`, `subscapular_mm`, `supraspinale_mm`, `calf_skinfold_mm` | mm |
| `arm_girth_flexed_cm`, `calf_girth_cm` | cm |
| `humerus_breadth_cm`, `femur_breadth_cm` | cm |

See [docs/diccionario_datos.md](docs/diccionario_datos.md).

## Methods and validation
- [docs/metodos.md](docs/metodos.md): equations, rounding, category rules, SANOVA, chi-square, circles and follow-up, with their sources.
- [docs/informe_validacion.md](docs/informe_validacion.md): expected vs obtained, with tolerances. It separates checks against the manual, hand calculations, cross-checks with R and comparisons with the classic SOMATOTYPE program.
- [docs/auditoria_base_BJJ.md](docs/auditoria_base_BJJ.md): audit of a real database (aggregated results only).

## Tests and tools
```bash
npm test
```
Runs 94 tests with `node:test` (Node ≥ 20); nothing to install.

```bash
npm run audit -- "<folder or .soma/.txt file>"
```
Audits a SOMATOTYPE database. Output goes to `private/`, which git ignores.

```bash
Rscript tools/crosscheck.R tests/fixtures/synthetic_three_groups.csv
```
Independent cross-check in R. `tools/crosscheck_categories.R` does the same for categories.

```bash
node tools/make_templates.mjs
```
Regenerates the templates.

## Privacy
- Data stay in the user's browser.
- The repository and demo contain **synthetic data only**.
- The audit tool pseudonymises IDs (HMAC-SHA256 with a local salt) and writes individual data only to `private/`.

## Source code and contact
Repository: https://github.com/eduardobaez-ux/somatotipo-heath-carter. Report bugs and suggestions at https://github.com/eduardobaez-ux/somatotipo-heath-carter/issues.

## Citation and licence
If you use this software, cite it as in [CITATION.cff](CITATION.cff), and cite Carter (2002) as well. [MIT](LICENSE) licence.

**Known limitations:** see the "Pendiente" section of [docs/informe_validacion.md](docs/informe_validacion.md).
