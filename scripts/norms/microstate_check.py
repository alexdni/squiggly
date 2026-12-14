"""Feasibility check and template derivation for microstates on the reference cohort.

Reads the GFP-peak maps written by `run-microstates.mjs peaks`, clusters them into template maps,
fits the templates back to every recording, and reports what decides whether microstates are worth
showing: retest reliability, split-half reliability, dependence on recording length, age effects,
site effects, overlap with alpha power, and the known Alzheimer's contrast.

    python scripts/norms/microstate_check.py <dataDir> [published_templates.json] [K]

With K (4 or 5), also prints lib/microstate-templates.ts's MAPS block for that many classes.

Writes <dataDir>/microstates/{templates.json, check.json}. The published templates (Koenig et al.
2023 meta-microstates, exported to JSON) are used only to name the clusters A-D and to report how
closely the cohort's maps match them; they are not written anywhere.
"""
import json, sys, os, glob
import numpy as np

D = sys.argv[1]
PUBLISHED = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != '-' else None
WRITE_K = int(sys.argv[3]) if len(sys.argv) > 3 else None
CH = ['Fp1','Fp2','F7','F3','Fz','F4','F8','T7','C3','Cz','C4','T8','P7','P3','Pz','P4','P8','O1','O2']
NCH = len(CH)
rng = np.random.default_rng(20261214)

# ---- load ----
meta = {}
for line in open(os.path.join(D, 'model', 'recordings.jsonl')):
    r = json.loads(line)
    meta[r['id']] = r
recs = []
for f in sorted(glob.glob(os.path.join(D, 'microstates', 'peaks', '*', '*.json'))):
    base = os.path.basename(f)[:-5]                    # <row id>.<cond>
    rid, cond = base.rsplit('.', 1)
    key = (rid[:-3] if rid.endswith(('-eo', '-ec')) else rid) + '.' + cond
    j = json.load(open(f))
    if 'skipped' in j or key not in meta or not j['peak_index']:
        continue
    maps = np.fromfile(f[:-5] + '.maps.f32', dtype=np.float32).reshape(-1, NCH).astype(np.float64)
    recs.append(dict(meta=meta[key], fs=j['fs'], runs=np.array(j['runs']), idx=np.array(j['peak_index']),
                     run=np.array(j['peak_run']), maps=maps, profile=j['profile']))
print(f'{len(recs)} recording-conditions with peaks', file=sys.stderr)

def unit(m):
    m = m - m.mean(axis=-1, keepdims=True)
    return m / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-12)

# ---- templates: polarity-invariant k-means over peak maps of the healthy cohort ----
def kmeans(X, k, restarts=20, iters=100):
    best = None
    for _ in range(restarts):
        C = X[rng.choice(len(X), k, replace=False)].copy()
        prev = None
        for _ in range(iters):
            lab = np.argmax(np.abs(X @ C.T), axis=1)
            if prev is not None and np.array_equal(lab, prev): break
            prev = lab
            for j in range(k):
                S = X[lab == j]
                if len(S) == 0: C[j] = X[rng.integers(len(X))]; continue
                # first principal direction of the member maps
                w, v = np.linalg.eigh(S.T @ S)
                C[j] = v[:, -1]
        gev = np.mean(np.max(np.abs(X @ C.T), axis=1) ** 2)   # maps are unit norm: unweighted
        if best is None or gev > best[0]: best = (gev, C.copy())
    return best

def sample(rows, per=300):
    out = []
    for r in rows:
        m = r['maps']
        # leave out the weakest and the most extreme fields, as is usual when clustering
        g = m.std(axis=1)
        ok = np.flatnonzero((g > np.quantile(g, 0.15)) & (g < np.quantile(g, 0.99)))
        out.append(unit(m[rng.choice(ok, min(per, len(ok)), replace=False)]))
    return np.vstack(out)

norm_rows = [r for r in recs if r['meta']['in_norm']]
X = sample(norm_rows)
print(f'clustering {len(X)} maps from {len(norm_rows)} recordings', file=sys.stderr)
check = {'n_recordings': len(recs), 'n_template_recordings': len(norm_rows), 'k': {}}
sol = {}
for k in range(3, 8):
    gev, C = kmeans(X, k)
    sol[k] = C
    check['k'][k] = {'gev': round(float(gev), 4)}

pub = json.load(open(PUBLISHED)) if PUBLISHED else None
def published(k):
    names = {'T7': 'T7/T3', 'T8': 'T8/T4', 'P7': 'P7/T5', 'P8': 'P8/T6'}
    chans = pub['channels']
    s = pub['sets'][str(k)]
    cols = [chans.index(names.get(c, c)) for c in CH]
    return s['labels'], unit(np.array(s['maps'])[:, cols])

def match(C, P):
    """best one-to-one assignment of clusters to published maps by |correlation|"""
    from itertools import permutations
    S = np.abs(C @ P.T)
    best = max(permutations(range(len(P))), key=lambda p: sum(S[i, p[i]] for i in range(len(C))))
    return list(best), S

templates = {}
for k in (4, 5):
    C = sol[k]
    if pub:
        labels, P = published(k)
        perm, S = match(C, P)
        order = np.argsort(perm)
        C = C[order]
        # orient each map like its published counterpart
        sign = np.sign(np.sum(C * P, axis=1)); sign[sign == 0] = 1
        C = C * sign[:, None]
        check['k'][k]['published_match'] = {labels[i]: round(float(abs(C[i] @ P[i])), 3) for i in range(k)}
        check['k'][k]['published_cross'] = np.round(np.abs(C @ P.T), 2).tolist()
    else:
        labels = [chr(65 + i) for i in range(k)]
    templates[k] = {'classes': labels, 'channels': CH, 'maps': np.round(C, 4).tolist()}

# split-sample stability: templates from two halves of the subjects
subj = sorted({(r['meta']['dataset'], r['meta']['subject']) for r in norm_rows})
half = set(map(tuple, rng.permutation(subj)[: len(subj) // 2].tolist()))
for k in (4, 5):
    a = kmeans(sample([r for r in norm_rows if (r['meta']['dataset'], r['meta']['subject']) in half]), k, restarts=10)[1]
    b = kmeans(sample([r for r in norm_rows if (r['meta']['dataset'], r['meta']['subject']) not in half]), k, restarts=10)[1]
    perm, S = match(a, b)
    check['k'][k]['split_half_template_r'] = [round(float(S[i, perm[i]]), 3) for i in range(k)]
# eyes open vs eyes closed templates
for k in (4,):
    a = kmeans(sample([r for r in norm_rows if r['meta']['condition'] == 'eo']), k, restarts=10)[1]
    b = kmeans(sample([r for r in norm_rows if r['meta']['condition'] == 'ec']), k, restarts=10)[1]
    perm, S = match(a, b)
    check['k'][k]['eo_vs_ec_template_r'] = [round(float(S[i, perm[i]]), 3) for i in range(k)]

json.dump({str(k): v for k, v in templates.items()}, open(os.path.join(D, 'microstates', 'templates.json'), 'w'))

# ---- fit ----
def fit(r, T, t0=None, t1=None):
    """metrics over the part of the recording's usable time between fractions t0..t1 (None = all)"""
    fs = r['fs']; runs = r['runs']; idx = r['idx']; prun = r['run']
    lens = runs[:, 1] - runs[:, 0]
    total = lens.sum()
    lo = 0 if t0 is None else t0 * total
    hi = total if t1 is None else t1 * total
    U = unit(r['maps'])
    g = r['maps'].std(axis=1)
    c = np.abs(U @ T.T)
    lab = np.argmax(c, axis=1)
    k = len(T)
    time = np.zeros(k); count = np.zeros(k); ev = np.zeros(k); tv = 0.0
    done = 0
    for ri, (a, b) in enumerate(runs):
        a2 = a + max(0, lo - done); b2 = a + min(b - a, hi - done)
        done += b - a
        if b2 - a2 < fs: continue
        sel = np.flatnonzero((prun == ri) & (idx >= a2) & (idx < b2))
        if len(sel) == 0: continue
        pi = idx[sel]; pl = lab[sel]
        # nearest-peak labelling: boundaries halfway between neighbouring peaks
        edges = np.concatenate([[a2], (pi[:-1] + pi[1:]) / 2.0, [b2]])
        dur = np.diff(edges)
        np.add.at(time, pl, dur)
        change = np.concatenate([[True], pl[1:] != pl[:-1]])
        np.add.at(count, pl[change], 1)
        np.add.at(ev, pl, (g[sel] * c[sel, pl]) ** 2)
        tv += np.sum(g[sel] ** 2)
    used = time.sum()
    if used <= 0: return None
    out = {'seconds': used / fs}
    for j in range(k):
        out[f'dur{j}'] = 1000 * time[j] / count[j] / fs if count[j] else np.nan
        out[f'occ{j}'] = count[j] * fs / used
        out[f'cov{j}'] = time[j] / used
        out[f'gev{j}'] = ev[j] / tv
    out['gev'] = ev.sum() / tv
    return out

def icc21(x, y):
    """two-way random, absolute agreement, single measure"""
    M = np.column_stack([x, y]); n, k = M.shape
    gm = M.mean(); rm = M.mean(axis=1); cm = M.mean(axis=0)
    msr = k * np.sum((rm - gm) ** 2) / (n - 1)
    msc = n * np.sum((cm - gm) ** 2) / (k - 1)
    mse = np.sum((M - rm[:, None] - cm[None, :] + gm) ** 2) / ((n - 1) * (k - 1))
    return (msr - mse) / (msr + (k - 1) * mse + k * (msc - mse) / n)

def summarise(K):
    T = np.array(templates[K]['maps']); names = templates[K]['classes']
    res = {}
    for r in recs:
        r['fit'] = fit(r, T)
    ok = [r for r in recs if r['fit'] and r['fit']['seconds'] >= 60]
    metrics = [f'{m}{j}' for m in ('dur', 'occ', 'cov') for j in range(K)]
    label = lambda m: f'{ {"dur": "duration", "occ": "occurrence", "cov": "coverage"}[m[:3]] } {names[int(m[3:])]}'
    res['n_fitted'] = len(ok)
    res['seconds_median'] = float(np.median([r['fit']['seconds'] for r in ok]))
    res['gev_median'] = round(float(np.median([r['fit']['gev'] for r in ok])), 3)
    for cond in ('eo', 'ec'):
        rows = [r for r in ok if r['meta']['condition'] == cond]
        out = {}
        nr = [r for r in rows if r['meta']['in_norm']]
        out['n_norm'] = len(nr)
        out['mean'] = {label(m): round(float(np.nanmean([r['fit'][m] for r in nr])), 3) for m in metrics}
        out['gev_median'] = round(float(np.median([r['fit']['gev'] for r in nr])), 3)
        # retest across sessions (ds004148)
        for s2, tag in (('session2', 'retest_s1_s2'), ('session3', 'retest_s1_s3')):
            a = {r['meta']['subject']: r for r in rows if r['meta']['dataset'] == 'ds004148' and r['meta']['session'] == 'session1'}
            b = {r['meta']['subject']: r for r in rows if r['meta']['dataset'] == 'ds004148' and r['meta']['session'] == s2}
            common = sorted(set(a) & set(b))
            if len(common) >= 20:
                out[tag] = {'n': len(common), **{label(m): round(float(icc21(
                    np.array([a[s]['fit'][m] for s in common]), np.array([b[s]['fit'][m] for s in common]))), 2) for m in metrics}}
        # first half against second half of the same recording
        h1 = [fit(r, T, 0, 0.5) for r in nr]; h2 = [fit(r, T, 0.5, 1) for r in nr]
        pair = [(x, y) for x, y in zip(h1, h2) if x and y]
        out['split_half'] = {'n': len(pair), **{label(m): round(float(icc21(
            np.array([p[0][m] for p in pair]), np.array([p[1][m] for p in pair]))), 2) for m in metrics}}
        # how much data is needed: the first 30/60/120 s against the whole recording
        full = [r for r in nr if r['fit']['seconds'] >= 170]
        for secs in (30, 60, 120):
            part = [fit(r, T, 0, secs / r['fit']['seconds']) for r in full]
            pair = [(p, r['fit']) for p, r in zip(part, full) if p]
            out[f'first_{secs}s_vs_all'] = {'n': len(pair), 'median_icc': round(float(np.median([icc21(
                np.array([p[0][m] for p in pair]), np.array([p[1][m] for p in pair])) for m in metrics])), 2)}
        # age, site, alpha
        age = np.array([r['meta']['age'] for r in nr])
        site = np.array([r['meta']['dataset'] for r in nr])
        feats = lambda r, keys: np.nanmean([np.log10(r['meta']['features'].get(k, np.nan)) for k in keys])
        post = ['P3', 'Pz', 'P4', 'O1', 'O2']
        alpha_rel = np.array([feats(r, [f'rel.alpha1.{c}' for c in post] + [f'rel.alpha2.{c}' for c in post]) for r in nr])
        alpha_abs = np.array([feats(r, [f'abs.alpha1.{c}' for c in post] + [f'abs.alpha2.{c}' for c in post]) for r in nr])
        iaf = np.array([np.nanmean([r['meta']['features'].get(f'iaf.{c}', np.nan) for c in post]) for r in nr])
        def r2(y, cols):
            okm = np.all(np.isfinite(np.column_stack(cols + [y])), axis=1)
            A = np.column_stack([np.ones(okm.sum())] + [c[okm] for c in cols]); yy = y[okm]
            beta = np.linalg.lstsq(A, yy, rcond=None)[0]
            return 1 - np.sum((yy - A @ beta) ** 2) / np.sum((yy - yy.mean()) ** 2)
        sites = sorted(set(site))
        dummies = [(site == s).astype(float) for s in sites[1:]]
        a1 = (age - 45) / 20
        out['age_r'] = {}; out['r2_age'] = {}; out['r2_site_after_age'] = {}; out['r2_alpha_after_age_site'] = {}
        for m in metrics:
            y = np.array([r['fit'][m] for r in nr])
            okm = np.isfinite(y)
            out['age_r'][label(m)] = round(float(np.corrcoef(age[okm], y[okm])[0, 1]), 2)
            base = r2(y, [a1, a1 ** 2])
            withsite = r2(y, [a1, a1 ** 2] + dummies)
            withalpha = r2(y, [a1, a1 ** 2] + dummies + [alpha_rel, alpha_abs, iaf])
            out['r2_age'][label(m)] = round(float(base), 3)
            out['r2_site_after_age'][label(m)] = round(float(withsite - base), 3)
            out['r2_alpha_after_age_site'][label(m)] = round(float(withalpha - withsite), 3)
        # Alzheimer's against controls in ds004504 (meta-analysis: longer A and B in AD)
        g = lambda name: [r for r in rows if r['meta']['dataset'] == 'ds004504' and r['meta']['cohort_group'] == name]
        groups = sorted({r['meta']['cohort_group'] for r in rows if r['meta']['dataset'] == 'ds004504'})
        out['ds004504_groups'] = {gr: len(g(gr)) for gr in groups}
        ctrl = g('control')
        for gr in groups:
            if gr == 'control' or len(g(gr)) < 10 or len(ctrl) < 10: continue
            d = {}
            for m in metrics:
                x = np.array([r['fit'][m] for r in g(gr)]); y = np.array([r['fit'][m] for r in ctrl])
                sp = np.sqrt(((len(x) - 1) * x.var(ddof=1) + (len(y) - 1) * y.var(ddof=1)) / (len(x) + len(y) - 2))
                d[label(m)] = round(float((x.mean() - y.mean()) / sp), 2)
            out[f'cohens_d_{gr}_vs_control'] = d
        res[cond] = out
    return res

for K in (4, 5):
    check[f'fit_k{K}'] = summarise(K)
json.dump(check, open(os.path.join(D, 'microstates', 'check.json'), 'w'), indent=1)
print(json.dumps(check, indent=1))

if WRITE_K:
    t = templates[WRITE_K]
    with open(os.path.join(D, 'microstates', f'templates-k{WRITE_K}.ts.txt'), 'w') as f:
        for name, m in zip(t['classes'], t['maps']):
            f.write(f"  // {name}\n  [{', '.join(f'{v:.4f}' for v in m)}],\n")
