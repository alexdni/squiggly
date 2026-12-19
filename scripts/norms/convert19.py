"""Reference-cohort recordings -> 19-channel EDF (0.1 uV steps) plus a manifest line each.

Usage: convert19.py <dataset> [n_procs] [limit] [--le]
                                            dataset: lemon | ds004148 | ds004504 | ds005385
Only channel selection, optional resampling of LEMON (2500 -> 500 Hz) and mean removal happen
here; cleaning, re-referencing and features are Squiggly's own pipeline.

--le writes the linked-ears cohort to edf19-le/ instead: the same 19 channels against the mean of
the two mastoid electrodes (TP9, TP10), which is how a recording made on linked ears reaches the
app. ds004504 was recorded against A1 and A2 and is written as it is. LEMON has no mastoid or ear
electrode and cannot be converted. Each manifest row carries how large each mastoid signal is
next to the scalp channels (`mastoid`), since one noisy mastoid would be in every channel.
"""
import csv, glob, json, os, re, sys, datetime
import numpy as np
import mne
mne.set_log_level('ERROR')
ROOT = os.path.expanduser('~/data/squiggly-norms')
LE = '--le' in sys.argv
OUT = 'edf19-le' if LE else 'edf19'
RECORDED_LE = {'ds004504'}   # datasets recorded against the two ears
CH19 = ['Fp1','Fp2','F7','F3','Fz','F4','F8','T7','C3','Cz','C4','T8','P7','P3','Pz','P4','P8','O1','O2']
ALIAS = {'T3':'T7','T4':'T8','T5':'P7','T6':'P8'}
PHYS = 3276.8  # uV; int16 * 0.1 uV

def canon(name):
    n = re.sub(r'^EEG\s+', '', name.strip()); n = re.sub(r'[-_](REF|LE|A1|A2|AVG)$', '', n, flags=re.I)
    n = n[0].upper() + n[1:].lower() if n else n
    n = {'Fp1':'Fp1','Fp2':'Fp2','Fz':'Fz','Cz':'Cz','Pz':'Pz'}.get(n, n)
    n = ALIAS.get(n, n)
    return n

def write_edf(path, data_uv, sfreq, labels):
    sf = int(round(sfreq)); n = data_uv.shape[1] // sf; ns = len(labels)
    x = data_uv[:, :n*sf] - data_uv[:, :n*sf].mean(axis=1, keepdims=True)
    clipped = float((np.abs(x) > PHYS).mean())
    dig = np.clip(np.round(x / 0.1), -32768, 32767).astype('<i2')
    f = lambda s, w: str(s)[:w].ljust(w).encode('ascii')
    hdr = f('0',8)+f('X X X X',80)+f('Startdate X X X X',80)+f('01.01.85',8)+f('00.00.00',8)+f(256*(ns+1),8)+f('',44)+f(n,8)+f(1,8)+f(ns,4)
    hdr += b''.join(f(l,16) for l in labels) + b''.join(f('',80) for _ in labels) + b''.join(f('uV',8) for _ in labels)
    hdr += b''.join(f(-3276.8,8) for _ in labels) + b''.join(f(3276.7,8) for _ in labels)
    hdr += b''.join(f(-32768,8) for _ in labels) + b''.join(f(32767,8) for _ in labels)
    hdr += b''.join(f('',80) for _ in labels) + b''.join(f(sf,8) for _ in labels) + b''.join(f('',32) for _ in labels)
    with open(path, 'wb') as fh:
        fh.write(hdr); fh.write(dig.reshape(ns, n, sf).transpose(1, 0, 2).tobytes())
    return n, clipped

def pick19(raw):
    m = {}
    for i, c in enumerate(raw.ch_names):
        k = canon(c)
        if k in CH19 and k not in m: m[k] = i
    missing = [c for c in CH19 if c not in m]
    if missing: raise RuntimeError(f'missing channels {missing}')
    return [m[c] for c in CH19]

def mastoid_reference(raw, idx):
    """The mean of TP9 and TP10 (volts), and each one's size next to the scalp channels in 1-40 Hz."""
    m = {canon(c).upper(): i for i, c in enumerate(raw.ch_names) if canon(c).upper() in ('TP9', 'TP10')}
    if len(m) != 2: raise RuntimeError('no mastoid electrodes (TP9, TP10)')
    both = [m['TP9'], m['TP10']]
    band = mne.filter.filter_data(raw.get_data(picks=list(idx) + both), raw.info['sfreq'], 1., 40., verbose='ERROR')
    mad = lambda x: float(1.4826 * np.median(np.abs(x - np.median(x))))
    scalp = float(np.median([mad(x) for x in band[:len(idx)]]))
    quality = dict(tp9=round(mad(band[-2]) / scalp, 3), tp10=round(mad(band[-1]) / scalp, 3), difference=round(mad(band[-2] - band[-1]) / scalp, 3))
    return raw.get_data(picks=both).mean(axis=0), quality

def emit(dataset, subject, session, raw, segments, meta, resample=None):
    idx = pick19(raw)
    if LE:
        if resample: raise RuntimeError('linked-ears conversion does not resample')
        meta = dict(meta, recorded_reference='LE')
        if dataset not in RECORDED_LE:
            ref, quality = mastoid_reference(raw, idx)
            meta['mastoid'] = quality
    raw19 = raw.copy().pick([raw.ch_names[i] for i in idx]).load_data()
    if resample: raw19.resample(resample)
    data = raw19.get_data() * 1e6
    if LE and dataset not in RECORDED_LE: data = data - ref * 1e6
    raw = raw19
    name = f'{dataset}_{subject}' + (f'_{session}' if session else '')
    out = os.path.join(ROOT, OUT, dataset, name + '.edf'); os.makedirs(os.path.dirname(out), exist_ok=True)
    dur, clipped = write_edf(out, data, raw.info['sfreq'], CH19)
    segments = {k: [[max(0, round(a, 2)), min(dur, round(b, 2))] for a, b in v if min(dur, b) - a >= 10] for k, v in segments.items()}
    return dict(id=name, dataset=dataset, subject=subject, session=session, file=out, sfreq=raw.info['sfreq'], duration=dur, clipped=clipped, segments=segments, **meta)

def tsv(path, key):
    return {r[key]: r for r in csv.DictReader(open(path, encoding='utf-8-sig'), delimiter='\t')}

def jobs_lemon():
    meta = {r['ID']: r for r in csv.DictReader(open(f'{ROOT}/raw/meta/lemon.meta.csv', encoding='utf-8-sig'))}
    jobs = []
    for f in sorted(glob.glob(f'{ROOT}/raw/lemon/*/*.vhdr')):
        if not os.path.exists(f[:-5] + '.eeg.done'): continue
        d = os.path.dirname(f); stem = os.path.basename(f)[:-5]
        # the header names its data and marker files as they were called at recording or by the
        # original participant id, not as the mirror stores them
        for line in open(f, encoding='utf-8', errors='replace'):
            m = re.match(r'(DataFile|MarkerFile)=(.+)', line.strip())
            if m and not os.path.exists(f'{d}/{m.group(2)}'):
                os.symlink(f"{stem}.{'eeg' if m.group(1) == 'DataFile' else 'vmrk'}", f'{d}/{m.group(2)}')
        jobs.append(('lemon', f, meta))
    return jobs
def do_lemon(f, meta):
    sub = os.path.basename(os.path.dirname(f)); m = meta.get(sub)   # the S3 mirror names files by INDI id
    if not m: raise RuntimeError('no demographics')
    raw = mne.io.read_raw_brainvision(f, preload=False)
    ev = sorted((a['onset'], a['description'].split('/')[-1].replace(' ', '')) for a in raw.annotations if a['description'].endswith(('S200', 'S210')))
    blocks = []
    for t, c in ev:
        if blocks and blocks[-1][0] == c and t - blocks[-1][2] < 4: blocks[-1][2] = t
        else: blocks.append([c, t, t])
    seg = {'eo': [], 'ec': []}
    for c, a, b in blocks: seg['eo' if c == 'S200' else 'ec'].append([a + 2, b + 2])   # S200 eyes open, S210 eyes closed
    lo, hi = (int(x) for x in m['Age'].split('-'))
    skid = (m.get('SKID_Diagnoses') or '').strip()
    return emit('lemon', sub, None, raw, seg, dict(age=(lo + hi) / 2, age_low=lo, age_high=hi, sex={'1': 'F', '2': 'M'}.get(m['Gender_ 1=female_2=male']), group='control', note=skid, recorded_reference='FCz', line_freq=50), resample=500)

def jobs_ds004148():
    p = tsv(f'{ROOT}/raw/meta/ds004148.participants.tsv', 'participant_id')
    subs = sorted({(m.group(1), m.group(2)) for f in glob.glob(f'{ROOT}/raw/ds004148/*/*/eeg/*.vhdr') if (m := re.search(r'(sub-\d+)_(ses-session\d)', f))})
    return [('ds004148', (s, ses), p) for s, ses in subs]
def do_ds004148(key, p):
    sub, ses = key; m = p[sub]; out = []
    # eyes open and eyes closed are separate files; each is analysed on its own
    for cond, task in (('eo', 'eyesopen'), ('ec', 'eyesclosed')):
        f = f'{ROOT}/raw/ds004148/{sub}/{ses}/eeg/{sub}_{ses}_task-{task}_eeg.vhdr'
        if not os.path.exists(f[:-5] + '.eeg.done'): continue
        r = mne.io.read_raw_brainvision(f, preload=True)
        out.append(emit('ds004148', sub, ses + '-' + cond, r, {cond: [[2, r.n_times / r.info['sfreq'] - 1]]},
                        dict(age=float(m['age']), age_low=float(m['age']), age_high=float(m['age']), sex=m['sex'].upper(), group='control', note='', recorded_reference='FCz', line_freq=50)))
    if not out: raise RuntimeError('no files')
    return out

def jobs_ds004504():
    p = tsv(f'{ROOT}/raw/meta/ds004504.participants.tsv', 'participant_id')
    return [('ds004504', f, p) for f in sorted(glob.glob(f'{ROOT}/raw/ds004504/*/eeg/*.set'))]
def do_ds004504(f, p):
    sub = re.search(r'(sub-\d+)', f).group(1); m = p[sub]
    raw = mne.io.read_raw_eeglab(f, preload=True); d = raw.n_times / raw.info['sfreq']
    return emit('ds004504', sub, None, raw, {'ec': [[2, d - 1]]}, dict(age=float(m['Age']), age_low=float(m['Age']), age_high=float(m['Age']), sex=m['Gender'], group={'C': 'control', 'A': 'alzheimers', 'F': 'ftd'}[m['Group']], note=f"MMSE {m['MMSE']}", recorded_reference='LE', line_freq=50))

def jobs_ds005385():
    p = tsv(f'{ROOT}/raw/meta/ds005385.participants.tsv', 'participant_id')
    subs = sorted({re.search(r'(sub-\d+)', f).group(1) for f in glob.glob(f'{ROOT}/raw/ds005385/*/ses-1/eeg/*_eeg.edf.done')})
    return [('ds005385', s, p) for s in subs]
def do_ds005385(sub, p):
    m = p[sub]; out = []
    for cond, task in (('eo', 'EyesOpen'), ('ec', 'EyesClosed')):
        f = f'{ROOT}/raw/ds005385/{sub}/ses-1/eeg/{sub}_ses-1_task-{task}_acq-pre_eeg.edf'
        if not os.path.exists(f + '.done'): continue
        r = mne.io.read_raw_edf(f, preload=True); d = r.n_times / r.info['sfreq']
        out.append(emit('ds005385', sub, 'ses-1-' + cond, r, {cond: [[2, d - 1]]}, dict(age=float(m['age']), age_low=float(m['age']), age_high=float(m['age']), sex=m['sex'].upper()[:1], group='control', note='', recorded_reference='unknown', line_freq=50)))
    return out

def run(job):
    ds, key, meta = job
    try:
        r = globals()['do_' + ds](key, meta)
        return r if isinstance(r, list) else [r]
    except Exception as e:
        return [dict(error=f'{type(e).__name__}: {e}', dataset=ds, key=str(key))]

if __name__ == '__main__':
    from multiprocessing import Pool
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    ds = args[0]; n = int(args[1]) if len(args) > 1 else 8
    jobs = globals()['jobs_' + ds]()
    if len(args) > 2: jobs = jobs[:int(args[2])]
    os.makedirs(f'{ROOT}/{OUT}', exist_ok=True)
    with Pool(n) as pool, open(f'{ROOT}/{OUT}/{ds}.manifest.jsonl', 'w') as out:
        ok = bad = 0
        for rows in pool.imap_unordered(run, jobs):
            for r in rows:
                out.write(json.dumps(r) + '\n'); out.flush()
                if 'error' in r: bad += 1; print('ERR', r)
                else: ok += 1
    print(ds, 'ok', ok, 'errors', bad)
