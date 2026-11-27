// Methods note and reproducibility manifest for "Export for manuscript". SPDX-License-Identifier: MIT

/** SHA-256 hex of a string (Web Crypto, available in browsers and Node ≥ 19). */
export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Reproducibility manifest (stable English keys).
 * @param {object} p { version, lang, settings, records (used), allCount, groups, rule, selection, chi, figure }
 */
export async function buildManifest(p) {
  const S = p.settings;
  const measuresKey = p.records.map(r => [r.athlete_id, r.group, r.date, r.visit, r.measures ? Object.values(r.measures) : [r.endo, r.meso, r.ecto]]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return {
    software: 'Somatotipo Heath–Carter (open source, MIT)', version: p.version, generated: new Date().toISOString(),
    export_language: p.lang,
    method: {
      equations: 'Carter (2002) decimal anthropometric somatotype; height-corrected endomorphy (x 170.18/height)',
      floor_rule: 'components <= 0 set to 0.1 and flagged; HWR <= 38.25 gives ectomorphy 0.1',
      precision: 'double precision internally; no intermediate rounding',
      display_decimals: p.dec, classification: p.classRule ?? null,
      category_rules: 'central (no difference > 1.0); two highest within 0.5 -> X-Y; balanced if other two within 0.5; else Xic Y (inclusive thresholds, integer tenths)',
      sanova_df: S.dfRule ?? 'carter', sad: '3D Euclidean distance in component units', sam_sav_divisor: 'n',
      sdd: 'sqrt(3*dX^2 + dY^2) (secondary source)', dispersion_circle: 'centre = projected mean (X,Y); radius = mean SDD to centre (SDM)',
      chi_square: { excluded_empty_categories: true, monte_carlo: p.chi?.monteCarlo ? { B: p.chi.monteCarlo.B, seed: p.chi.monteCarlo.seed, method: p.chi.monteCarlo.method, p_formula: '(1 + #{X2sim >= X2obs})/(B + 1)' } : null },
      migratory_distance: 'sum of SAD between consecutive visits ordered by date then visit',
    },
    filters: { groups_included: p.groups, groups_excluded: S.groupsOff ?? [], chart_visit_filter: S.visit ?? 'all',
      one_assessment_per_athlete: p.rule, ties: p.selection?.ties?.length ?? 0, athletes_in_several_groups: p.selection?.multiGroup?.length ?? 0, excluded: p.selection?.excluded?.length ?? 0 },
    data: { assessments_in_project: p.allCount, assessments_used: p.records.length, with_stored_components: p.records.filter(r => r.componentSource === 'stored').length, athletes_used: new Set(p.records.map(r => r.athlete_id)).size,
      fingerprint_sha256: await sha256(JSON.stringify(measuresKey)) },
    figure: p.figure ?? null,
  };
}

/** Methods paragraph(s) in the export language. */
export function methodsText(t, p) {
  const out = [
    t('m_soft', { v: p.version }),
    t('m_eq'),
    t('m_prec', { d: p.dec.mean }),
    t('m_class', { rule: p.classNote ?? '' }),
    t('m_indep', { r: p.ruleLabel }),
    t('m_sanova', { df: t(p.dfRule === 'cressie' ? 'df_cressie' : 'df_carter') }),
    t('m_chi', { mc: p.chi?.monteCarlo ? t('m_chi_mc', { b: p.chi.monteCarlo.B, s: p.chi.monteCarlo.seed }) : '' }),
    t('m_circles'),
    t('m_long'),
    t('m_repro', { h: p.fingerprint.slice(0, 16) }),
  ];
  return out.filter(Boolean);
}
