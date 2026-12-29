"""Train the network on clean stretches of your own DVR, damaged artificially.
  python train.py prepare DATA_DIR clip1 clip2 ...
  python train.py train DATA_DIR MINUTES [resume]
  python train.py train DATA_DIR MINUTES specks   continues model.pt with black and white specks as well, writes specks.pt"""
import math, os, queue, sys, threading, time
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
import torch
import torch.nn.functional as F

import core
from core import OFFSETS, RADIUS, LR_H

rng_local = threading.local()


def rng():
    if not hasattr(rng_local, "r"):
        rng_local.r = np.random.default_rng()
    return rng_local.r


# ---------------------------------------------------------------- artificial analog damage
def field(r, h, w, gh, gw):
    return cv2.resize(r.standard_normal((gh, gw)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)


def band(r, h, w):
    """Soft-edged horizontal band, sometimes fading out towards one side."""
    y0, t = r.uniform(-.1, 1) * h, h * r.choice([.015, .06, .2, .5]) * r.uniform(.6, 1.6)
    soft = r.uniform(.5, 1 + t * .4)
    y = np.arange(h, dtype=np.float32)
    e = np.clip((y - y0) / soft, 0, 1) * np.clip((y0 + t - y) / soft, 0, 1)
    x = np.ones(w, np.float32)
    if r.random() < .4:
        x = np.clip(np.linspace(r.uniform(-1, 1), r.uniform(.5, 2.5), w), 0, 1).astype(np.float32)[::r.choice([-1, 1])]
    return e[:, None] * x[None]


def specks(r, Y, C, m, amp):
    """Weak radio signal: every line breaks up into hard black and white dashes, the colour into blots."""
    h, w = Y.shape
    f, lean = r.uniform(.2, .3), field(r, h, w, 5, 7) * r.uniform(0, .45)
    yy = np.arange(h, dtype=np.float32)[:, None] - h / 2
    def dashes(sx, sy):  # 2 to 3 pixels wide, some lines high, leaning to one side or the other
        n = cv2.GaussianBlur(r.standard_normal((h // 2 + 1, w)).astype(np.float32), (0, 0), sigmaX=sx, sigmaY=sy)
        n = cv2.resize(n, (w, h + 2), interpolation=cv2.INTER_LINEAR)[:h]
        return n / n.std()
    turn = 2 * math.pi * f * (np.arange(w, dtype=np.float32)[None] + lean * yy * .5)
    n = dashes(1.5, .8) * np.cos(turn) + dashes(1.5, .8) * np.sin(turn)  # noise around the colour carrier
    edge = cv2.blur(np.abs(cv2.Sobel(Y, cv2.CV_32F, 1, 0)), (15, 5)) / 60
    m = m * np.clip(field(r, h, w, 4, 5) * r.uniform(0, .5) + .7 + edge * r.uniform(0, .6), 0, 1.5)
    Y += m * amp * 1.3 * n
    low = dashes(.8, .45) + .7 * n
    k = np.clip(m * amp / 45 + field(r, h, w, 5, 6) * .2, 0, 1.1)
    for end, hit in ((r.uniform(0, 35), low), (r.uniform(170, 255), -low - r.uniform(.3, 1.5))):  # whole dashes fall to black, some to white
        Y += np.clip((hit - (3.8 - 2.3 * k)) * 2, 0, 1) * (end - Y)
    np.clip(Y, 0, 255, out=Y)
    C += (m * amp * r.uniform(.2, 1.2))[..., None] * np.stack([field(r, h, w, h // 6, w // 9), field(r, h, w, h // 6, w // 9)], -1)


def damage(win, speck=False):
    """win (7,h,w,3) uint8 YCrCb in OFFSETS order -> damaged copy."""
    r = rng()
    n, h, w, _ = win.shape
    v = win.astype(np.float32)
    Y, C = v[..., 0], v[..., 1:] - 128
    sev = r.uniform(0, 1)
    order = np.argsort(OFFSETS)  # chronological, so events can span neighbouring frames
    halo, dots, nsig, csig = r.uniform(0, 1.2) * (r.random() < .5), r.uniform(0, 9) * (r.random() < .5), r.uniform(0, 12) * sev, r.uniform(0, 14) * sev
    fsc = r.uniform(.2, .3)
    xx, yy = np.meshgrid(np.arange(w), np.arange(h))
    if halo:
        for i in range(n):
            Y[i] += halo * (Y[i] - cv2.GaussianBlur(Y[i], (0, 0), r.uniform(.8, 1.6)))
    for _ in range(r.poisson(1 + 5 * sev)):  # damage events
        a = r.integers(0, n); fr = order[a:a + r.choice([1, 1, 1, 2, 3])]
        kind = r.choice(["rainbow", "hue", "nocolor", "tint", "tear", "streak", "gain", "snow", "cross"],
                        p=[.24, .14, .14, .1, .1, .07, .05, .08, .08])
        m = band(r, h, w) if r.random() < .75 or kind in ("tear", "streak", "snow", "cross") else np.ones((h, w), np.float32)
        a0, slope = r.uniform(-math.pi, math.pi), r.normal(0, .06)
        amp, g = r.uniform(5, 75), r.uniform(0, 1.6)
        for i in fr:
            if kind in ("rainbow", "hue"):
                ang = (a0 + slope * yy if kind == "rainbow" else np.full((h, w), a0 * .6)).astype(np.float32)
                c, s = np.cos(ang), np.sin(ang)
                rot = np.stack([c * C[i, ..., 0] - s * C[i, ..., 1], s * C[i, ..., 0] + c * C[i, ..., 1]], -1) * g
                if kind == "rainbow":
                    rot += amp * np.stack([c, s], -1)
                C[i] += m[..., None] * (rot - C[i])
            elif kind == "nocolor":
                C[i] *= 1 - m[..., None] * r.choice([1, 1, r.uniform(.3, 1)])
            elif kind == "tint":
                C[i] += m[..., None] * np.stack([field(r, h, w, 3, 4), field(r, h, w, 3, 4)], -1) * amp * .5
            elif kind == "tear":
                sh = r.uniform(-45, 45) * m[:, :1] * np.exp(-r.uniform(0, .05) * yy[:, :1]) + (r.normal(0, 3, (h, 1)) * (m[:, :1] > 0) if r.random() < .4 else 0)
                mx = (xx + sh).astype(np.float32)
                Y[i] = cv2.remap(Y[i], mx, yy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                C[i] = cv2.remap(C[i], mx, yy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            elif kind == "streak":
                for _ in range(r.integers(1, 7)):
                    y0, x0 = r.integers(0, h), r.integers(-w // 2, w)
                    Y[i, y0:y0 + r.integers(1, 4), max(x0, 0):max(x0 + r.integers(10, w), 0)] += r.choice([-1, 1]) * r.uniform(30, 200)
            elif kind == "gain":
                Y[i] = Y[i] * (1 + m * r.uniform(-.4, .4)) + m * r.uniform(-25, 25)
            elif kind == "cross":  # colour carrier leaking into luma: moire and harsh edges
                edge = Y[i] - cv2.GaussianBlur(Y[i], (0, 0), 1.5)
                pat = np.sin(2 * math.pi * (fsc * xx + slope * yy) + a0 + math.pi * yy).astype(np.float32)
                Y[i] += m * (edge * r.uniform(.5, 3) + pat * r.uniform(5, 45) * np.minimum(cv2.blur(np.abs(edge), (9, 3)) / 10 + .2, 1.5))
            elif r.random() < .4:  # signal gone: jagged white/black noise with random colour
                nz = cv2.resize(r.standard_normal((h // 2, w // 6)).astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) * 110
                Y[i] += np.minimum(m * 2, 1) * (r.uniform(0, 255) + nz - Y[i])
                C[i] += m[..., None] * (amp * 1.5 * np.stack([np.cos(a0 + slope * yy), np.sin(a0 + slope * yy)], -1) - C[i])
            else:
                Y[i] += m * cv2.blur(r.standard_normal((h, w)).astype(np.float32), (3, 1)) * r.uniform(20, 110)
    if speck and r.random() < .8:
        a = r.integers(0, n); fr = order[a:a + r.choice([1, 2, 3, 7])] if r.random() < .6 else order
        m, amp = band(r, h, w) if r.random() < .5 else np.ones((h, w), np.float32), r.uniform(8, 75)
        for i in fr:
            specks(r, Y[i], C[i], m, amp * r.uniform(.5, 1.2))
    q = int(r.uniform(35, 97))
    out = np.empty_like(win)
    for i in range(n):
        if r.random() < .5 * sev:
            C[i] *= r.uniform(.4, 1.4)
        if nsig > 1:
            Y[i] += cv2.blur(r.standard_normal((h, w)).astype(np.float32), (int(r.integers(1, 4)), 1)) * nsig * 1.5
        if csig > 1:
            C[i] += np.stack([field(r, h, w, h // 3, w // 10), field(r, h, w, h // 3, w // 10)], -1) * csig
        if dots:
            e = np.minimum(np.abs(cv2.Sobel(Y[i], cv2.CV_32F, 1, 0)) / 120, 2) + .4
            Y[i] += dots * cv2.blur(e, (15, 1)) * np.sin(2 * math.pi * fsc * xx + math.pi * yy + r.uniform(0, 6.28)).astype(np.float32)
        f = np.clip(np.concatenate([Y[i][..., None], C[i] + 128], -1), 0, 255).astype(np.uint8)
        if q < 90:  # cheap goggle/DVR recorders compress hard
            f = core.ycc(cv2.imdecode(cv2.imencode(".jpg", cv2.cvtColor(f, cv2.COLOR_YCrCb2BGR), [1, q])[1], 1))
        out[i] = f
    return out


# ---------------------------------------------------------------- data
def make_window(job):
    path, t, info = job
    W, H = info["lw"] * 2, LR_H * 2
    fr = list(core.reader(path, W, H, t, (2 * RADIUS + 1.5) / info["fps"]))[:2 * RADIUS + 1]
    if len(fr) < 2 * RADIUS + 1:
        return None
    fr = [fr[RADIUS + o] for o in OFFSETS]
    lr = np.stack([core.ycc(cv2.resize(f, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)) for f in fr])
    fl = core.flows([cv2.GaussianBlur(cv2.resize(l[..., 0], None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA), (0, 0), 1) for l in lr])
    big = np.stack([core.ycc(f) for f in fr]).astype(np.float32)
    gy, gx = np.mgrid[0:H, 0:W].astype(np.float32)
    al = [big[0]]
    for k in range(6):
        f = cv2.resize(fl[k], (W, H)) * 4
        al.append(cv2.remap(big[k + 1], gx + f[..., 0], gy + f[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE))
    al = np.stack(al)
    med = np.median(al[..., 1:], 0)
    bad = float(np.abs(cv2.blur(big[0][..., 1:], (9, 9)) - cv2.blur(med, (9, 9))).mean())
    # target: colour by majority of the aligned frames, luma averaged only where frames agree, then sharpened
    wt = np.exp(-((al[..., 0] - al[:1, ..., 0]) / 7) ** 2)
    y = (wt * al[..., 0]).sum(0) / wt.sum(0)
    y += .6 * (y - cv2.GaussianBlur(y, (0, 0), 1.8))
    hr = np.concatenate([y[..., None], cv2.GaussianBlur(med, (0, 0), 1)], -1)
    dirty = float(np.abs(big[0][..., 0] - np.median(al[..., 0], 0)).mean())
    return bad, dirty, lr, np.clip(hr, 0, 255).astype(np.uint8)


def prepare(folder, clips, per_min=28, keep=70, least=6):
    os.makedirs(folder, exist_ok=True)
    jobs = []
    for c in clips:
        info = core.probe(c)
        k = max(least, int(info["dur"] / 60 * per_min))
        jobs += [(c, t, info) for t in np.linspace(.3, info["dur"] - 1, k)]
    with ThreadPoolExecutor(5) as ex:
        res = [r for r in ex.map(make_window, jobs) if r]
    cut = [np.percentile([r[k] for r in res], keep) for k in (0, 1)]  # drop the ones with visibly unstable colour or brightness
    res = [r for r in res if r[0] <= cut[0] and r[1] <= cut[1]]
    np.save(f"{folder}/lr.npy", np.stack([r[2] for r in res]))
    np.save(f"{folder}/hr.npy", np.stack([r[3] for r in res]))
    print(len(res), "von", len(jobs), "Fenstern behalten")


def sample(lr, hr, S=192, speck=False):
    r = rng()
    i = r.integers(len(lr))
    _, h, w, _ = lr[i].shape
    y, x = r.integers(0, (h - S) // 2) * 2, r.integers(0, (w - S) // 2) * 2
    a = np.array(lr[i, :, y:y + S, x:x + S]); b = np.array(hr[i, 2 * y:2 * (y + S), 2 * x:2 * (x + S)])
    if r.random() < .5:
        a, b = a[:, :, ::-1].copy(), b[:, ::-1].copy()
    if r.random() < .5:  # vary exposure and saturation so other cameras work too
        g, o, s = r.uniform(.6, 1.2), r.uniform(-15, 25), r.uniform(.4, 1.4)
        lut = [np.clip(np.arange(256) * g + o, 0, 255).astype(np.uint8), np.clip((np.arange(256) - 128.) * s + 128, 0, 255).astype(np.uint8)]
        a = np.stack([lut[0][a[..., 0]], lut[1][a[..., 1]], lut[1][a[..., 2]]], -1)
        b = np.stack([lut[0][b[..., 0]], lut[1][b[..., 1]], lut[1][b[..., 2]]], -1)
    a = damage(a, speck)
    g = [cv2.GaussianBlur(cv2.resize(f[..., 0], None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA), (0, 0), 1) for f in a]
    return a, core.flows(g), b


def loss_fn(o, t):
    ch = lambda d: torch.sqrt(d * d + 1e-6)
    d = o - t
    col = ch(d[:, 1:]).mean() + ch(F.avg_pool2d(d[:, 1:], 16)).mean()
    gx, gy = d[:, :1, :, 1:] - d[:, :1, :, :-1], d[:, :1, 1:] - d[:, :1, :-1]
    fo, ft = torch.fft.rfft2(o[:, 0], norm="ortho"), torch.fft.rfft2(t[:, 0], norm="ortho")
    return 2 * ch(d[:, 0]).mean() + 1.5 * col + .5 * (ch(gx).mean() + ch(gy).mean()) + .05 * (fo - ft).abs().mean()


def train(folder, minutes, resume=False, bs=8, speck=False, rest=0, workers=10):
    """rest: pause after each step as a share of its time, so the computer stays usable."""
    out, top = core.MODEL.replace("model.pt", "specks.pt") if speck else core.MODEL, 1.5e-4 if resume else 3e-4
    lr, hr = np.load(f"{folder}/lr.npy", mmap_mode="r"), np.load(f"{folder}/hr.npy", mmap_mode="r")
    net = core.load_model().train() if resume else core.Net().cuda()
    ema = {k: v.detach().clone() for k, v in net.state_dict().items()}
    opt = torch.optim.AdamW(net.parameters(), 3e-4, weight_decay=1e-4)
    scaler = torch.amp.GradScaler("cuda")
    q = queue.Queue(64)

    def work():
        while True:
            q.put(sample(lr, hr, speck=speck))
    for _ in range(workers):
        threading.Thread(target=work, daemon=True).start()
    t0, step, run = time.time(), 0, []
    while (p := (time.time() - t0) / 60 / minutes) < 1:
        for g in opt.param_groups:
            g["lr"] = top * min(1, (step + 1) / 200) * (.02 + .98 * .5 * (1 + math.cos(math.pi * p)))
        begin = time.time()
        a, f, b = (torch.from_numpy(np.stack(z)).cuda(non_blocking=True) for z in zip(*(q.get() for _ in range(bs))))
        a, b = a.permute(0, 1, 4, 2, 3).float() / 255, b.permute(0, 3, 1, 2).float() / 255
        with torch.autocast("cuda", torch.float16):
            o = net(core.candidates(a, f))
        L = loss_fn(o.float(), b)
        opt.zero_grad(set_to_none=True)
        scaler.scale(L).backward(); scaler.unscale_(opt)
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.)
        scaler.step(opt); scaler.update()
        step += 1; run.append(L.detach())
        d = min(.998, step / (step + 50))
        with torch.no_grad():
            for k, v in net.state_dict().items():
                ema[k].lerp_(v, 1 - d)
        if rest:
            torch.cuda.synchronize(); time.sleep((time.time() - begin) * rest)
        if step % 250 == 0:
            print(f"{step} {(time.time() - t0) / 60:.1f}min loss {torch.stack(run).mean():.4f} queue {q.qsize()}", flush=True); run = []
        if step % 1000 == 0:
            torch.save(ema, out)
    torch.save(ema, out)
    print("fertig", step)


if __name__ == "__main__":
    if sys.argv[1] == "prepare":
        prepare(sys.argv[2], sys.argv[3:])
    else:
        train(sys.argv[2], float(sys.argv[3]), "resume" in sys.argv or "specks" in sys.argv, speck="specks" in sys.argv)
