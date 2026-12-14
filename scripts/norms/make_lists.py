# Builds URL lists for the files the reference cohort needs. Run with python3 -I.
import re, sys, urllib.request, urllib.parse, os
OUT = sys.argv[1]
def s3_keys(prefix):
    token = None
    while True:
        q = {'list-type': '2', 'prefix': prefix, 'max-keys': '1000'}
        if token: q['continuation-token'] = token
        x = urllib.request.urlopen('https://s3.amazonaws.com/openneuro.org?' + urllib.parse.urlencode(q), timeout=120).read().decode()
        for k in re.findall(r'<Key>([^<]+)</Key>', x): yield k
        m = re.search(r'<NextContinuationToken>([^<]+)<', x)
        if not m: return
        token = m.group(1)
def write(name, keys):
    with open(os.path.join(OUT, name), 'w') as f:
        for k in keys: f.write(f'https://s3.amazonaws.com/openneuro.org/{k}\t{k}\n')
    print(name, len(keys))
d = [k for k in s3_keys('ds005385/sub-') if '/ses-1/' in k and 'acq-pre' in k and k.endswith(('_eeg.edf', '_channels.tsv', '_eeg.json'))]
write('ds005385.list', d)
t = [k for k in s3_keys('ds004148/sub-') if re.search(r'task-eyes(open|closed)_(eeg\.(eeg|vhdr|vmrk)|channels\.tsv)$', k)]
write('ds004148.list', t)
a = [k for k in s3_keys('ds004504/sub-') if k.endswith(('_eeg.set', '_channels.tsv', '_eeg.json', '_eeg.fdt'))]
write('ds004504.list', a)
# LEMON: the raw resting EEG on the INDI S3 mirror, which names files by INDI id. Files are stored
# under the original participant id's directory; convert19.py links them under the original names.
import csv, io
S3 = 'https://fcp-indi.s3.amazonaws.com/data/Projects/INDI/MPI-LEMON/'
names = csv.DictReader(io.StringIO(urllib.request.urlopen(S3 + 'name_match.csv', timeout=120).read().decode()))
n = 0
with open(os.path.join(OUT, 'lemon.list'), 'w') as f:
    for r in names:
        s, i = r['Initial_ID'], r['INDI_ID']
        n += 1
        for ext in ('vhdr', 'vmrk', 'eeg'):
            f.write(f'{S3}EEG_MPILMBB_LEMON/EEG_Raw_BIDS_ID/{i}/RSEEG/{i}.{ext}\tlemon/{s}/{i}.{ext}\n')
print('lemon.list', n, '(participants without raw resting EEG fail to download and are skipped)')
