"""Fixed-camera foreground regression triage, not a real-world fidelity score.
Requires Pillow. Input: two unmodified Civita browser QA ZIP artifacts.
Exit 0: below configured review threshold; 1: review; 2: incompatible input.
"""
import argparse
import io
import json
import math
import sys
import zipfile
from PIL import Image, ImageChops

KEYS = ('camera', 'target', 'cameraProjection', 'previewHour', 'lighting', 'view', 'paused', 'moving')
HOME_ROI = (.02, .35, .34, .84)


def capture(path, label):
    with zipfile.ZipFile(path) as z:
        report = json.loads(z.read('report.json'))
        matches = [(s, c) for s in report['sessions'] for c in s['captures'] if c['label'] == label]
        if len(matches) != 1:
            raise ValueError('Expected exactly one capture: ' + label)
        session, c = matches[0]
        if report.get('failures') or any(session.get(k) for k in ('errors', 'missingAssets', 'captureFailures')):
            raise ValueError('QA report contains runtime, asset or capture failures')
        state = c['state']
        if any(k not in state for k in KEYS) or not state['paused'] or state['moving']:
            raise ValueError('Incomplete or moving capture')
        im = Image.open(io.BytesIO(z.read(c['file'])))
        if im.format != 'PNG' or im.width * im.height > 20_000_000:
            raise ValueError('Expected bounded PNG capture')
        return {k: state[k] for k in KEYS}, report['device'], session['viewport'], im.convert('RGB')


def compare(before, after, label='home', roi=HOME_ROI, pixel_delta=30, review_fraction=.12):
    if len(roi) != 4 or not all(math.isfinite(x) for x in roi) or not (0 <= roi[0] < roi[2] <= 1 and 0 <= roi[1] < roi[3] <= 1):
        raise ValueError('Invalid normalized crop')
    if not (0 <= pixel_delta <= 255 and 0 <= review_fraction <= 1):
        raise ValueError('Invalid thresholds')
    a, b = capture(before, label), capture(after, label)
    if a[:3] != b[:3] or a[3].size != b[3].size:
        raise ValueError('Camera, lighting, device or viewport mismatch; no comparison')
    w, h = a[3].size
    box = tuple(int(v * (w if i % 2 == 0 else h)) for i, v in enumerate(roi))
    count = (box[2] - box[0]) * (box[3] - box[1])
    if count <= 0:
        raise ValueError('Empty crop')
    delta = ImageChops.difference(a[3].crop(box), b[3].crop(box))
    total = changed = 0
    for rgb in delta.getdata():
        v = sum(rgb)
        total += v
        changed += v > 3 * pixel_delta
    fraction = changed / count
    return {'label': label, 'crop_px': box, 'pixels': count, 'mean_rgb_abs_delta': total / (3 * count),
            'changed_fraction': fraction, 'pixel_delta': pixel_delta, 'review_fraction': review_fraction,
            'review_required': fraction >= review_fraction, 'not_fidelity_score': True}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('before')
    p.add_argument('after')
    p.add_argument('--label', default='home')
    p.add_argument('--roi', type=float, nargs=4, default=HOME_ROI)
    p.add_argument('--pixel-delta', type=float, default=30)
    p.add_argument('--review-fraction', type=float, default=.12)
    args = p.parse_args()
    try:
        result = compare(args.before, args.after, args.label, args.roi, args.pixel_delta, args.review_fraction)
        print(json.dumps(result, indent=2))
        sys.exit(int(result['review_required']))
    except (ValueError, KeyError, TypeError, OSError, zipfile.BadZipFile) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(2)
