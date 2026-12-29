"""Shared engine: ffmpeg I/O, motion alignment, network, video processing."""
import os, queue, re, subprocess, threading
from concurrent.futures import ThreadPoolExecutor

import cv2
import imageio_ffmpeg
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

cv2.setNumThreads(1)  # parallelism comes from our own thread pool
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.pt")
OFFSETS = (0, -1, 1, -2, 2, -4, 4)  # frames the network sees, relative to the current one
RADIUS = 4
LR_H = 480  # analog video has no more real lines than this; the network outputs 2x
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def probe(path):
    txt = subprocess.run([FFMPEG, "-hide_banner", "-i", path], stderr=subprocess.PIPE, stdin=subprocess.DEVNULL,
                         creationflags=NOWIN).stderr.decode("utf8", "replace")
    v = re.search(r"Video:.*?(\d{2,5})x(\d{2,5}).*?([\d.]+) fps", txt)
    if not v:
        raise ValueError(f"Kein lesbares Video: {path}")
    d = re.search(r"Duration: (\d+):(\d+):([\d.]+)", txt)
    dur = int(d[1]) * 3600 + int(d[2]) * 60 + float(d[3]) if d else 0.0
    w, h, fps = int(v[1]), int(v[2]), float(v[3])
    return {"w": w, "h": h, "fps": fps, "dur": dur, "lw": max(16, round(w * LR_H / h / 16) * 16)}


def reader(path, w, h, start=0.0, dur=None, fps=None):
    cmd = [FFMPEG, "-v", "error", "-ss", str(start), "-i", path]
    if dur:
        cmd += ["-t", str(dur)]
    vf = (f"fps={fps}," if fps else "") + f"scale={w}:{h}:flags=area"
    cmd += ["-map", "0:v:0", "-vf", vf, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stdin=subprocess.DEVNULL, creationflags=NOWIN)
    try:
        while len(b := p.stdout.read(w * h * 3)) == w * h * 3:
            yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    finally:
        p.kill()
        p.wait()


# ---------------------------------------------------------------- alignment
_local = threading.local()


def flow_gray(bgr):
    g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    return cv2.GaussianBlur(cv2.resize(g, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA), (0, 0), 1)


def _dis(a, b):
    if not hasattr(_local, "dis"):
        _local.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
    return _local.dis.calc(a, b, None)


def flows(grays):
    """grays in OFFSETS order -> (7, h/2, w/2, 2): centre->each neighbour, then previous->next.
    The last one never looks at the centre frame, so a torn centre cannot mislead it."""
    f = [_dis(grays[0], g) for g in grays[1:]] + [_dis(grays[1], grays[2])]
    return np.stack(f).astype(np.float32)


def warp(x, flow):
    b, _, h, w = x.shape
    y, xx = torch.meshgrid(torch.arange(h, device=x.device), torch.arange(w, device=x.device), indexing="ij")
    gx = (xx + flow[:, 0]) * 2 / (w - 1) - 1
    gy = (y + flow[:, 1]) * 2 / (h - 1) - 1
    return F.grid_sample(x.float(), torch.stack([gx, gy], -1).float(), align_corners=True, padding_mode="border")


def candidates(win, fl):
    """win (B,7,3,H,W) YCrCb in 0..1, fl (B,7,h,w,2) -> (B,10,3,H,W) aligned candidates."""
    b, n, c, h, w = win.shape
    k = fl.shape[1]
    f = F.interpolate(fl.flatten(0, 1).permute(0, 3, 1, 2).float(), (h, w), mode="bilinear") * 2
    f = f.view(b, k, 2, h, w)
    mid = f[:, -1]
    src = torch.cat([win[:, 1:], win[:, 1:3]], 1).flatten(0, 1)
    fall = torch.cat([f[:, :-1], -mid[:, None] / 2, mid[:, None] / 2], 1).flatten(0, 1)
    al = warp(src, fall).view(b, n + 1, c, h, w)
    al = torch.cat([win.float(), al], 1)[:, [0] + list(range(n, 2 * n + 1))]
    return torch.cat([al, al[:, :n].median(1, keepdim=True).values], 1)


# ---------------------------------------------------------------- network
class Res(nn.Module):
    def __init__(s, c):
        super().__init__()
        s.b = nn.Sequential(nn.Conv2d(c, c, 3, 1, 1), nn.GELU(), nn.Conv2d(c, c, 3, 1, 1))

    def forward(s, x):
        return x + s.b(x)


class Net(nn.Module):
    """U-Net that chooses, per pixel, which aligned frame to trust (separately for luma and
    chroma) and adds a 2x-resolution detail residual."""

    def __init__(s, w=(64, 128, 192), n=10):
        super().__init__()
        s.n = n
        s.inp = nn.Sequential(nn.PixelUnshuffle(2), nn.Conv2d(n * 3 * 4, w[0], 3, 1, 1), Res(w[0]), Res(w[0]))
        s.d1 = nn.Sequential(nn.Conv2d(w[0], w[1], 4, 2, 1), Res(w[1]), Res(w[1]))
        s.d2 = nn.Sequential(nn.Conv2d(w[1], w[2], 4, 2, 1), Res(w[2]), Res(w[2]), Res(w[2]))
        s.u1 = nn.Conv2d(w[2], w[1] * 4, 1)
        s.r1 = nn.Sequential(Res(w[1]), Res(w[1]))
        s.u0 = nn.Conv2d(w[1], w[0] * 4, 1)
        s.r0 = nn.Sequential(Res(w[0]), Res(w[0]), Res(w[0]))
        s.wt = nn.Conv2d(w[0], 2 * n * 4, 3, 1, 1)
        s.hr = nn.Conv2d(w[0], 3 * 16, 3, 1, 1)
        nn.init.zeros_(s.hr.weight); nn.init.zeros_(s.hr.bias)

    def forward(s, cand):
        b, n, _, h, w = cand.shape
        x0 = s.inp((cand - .5).flatten(1, 2))
        x1 = s.d1(x0)
        x = s.r1(F.pixel_shuffle(s.u1(s.d2(x1)), 2) + x1)
        x = s.r0(F.pixel_shuffle(s.u0(x), 2) + x0)
        wt = F.pixel_shuffle(s.wt(x), 2).float().view(b, 2, n, h, w).softmax(2)
        y = (wt[:, 0] * cand[:, :, 0]).sum(1, keepdim=True)
        c = (wt[:, 1, :, None] * cand[:, :, 1:]).sum(1)
        up = F.interpolate(torch.cat([y, c], 1), scale_factor=2, mode="bicubic", align_corners=False)
        return up + F.pixel_shuffle(s.hr(x), 4).float()


def load_model(path=MODEL):
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    net = Net().to(dev).eval()
    net.load_state_dict(torch.load(path, map_location=dev, weights_only=True))
    return net


def ycc(bgr):
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb)


@torch.inference_mode()
def restore(net, win, fl, strength=1.0):
    """win uint8 YCrCb (B,7,H,W,3), fl (B,7,h,w,2) -> uint8 BGR (B,2H,2W,3)."""
    dev = next(net.parameters()).device
    x = torch.from_numpy(win).to(dev).permute(0, 1, 4, 2, 3).float() / 255
    with torch.autocast(dev.type, torch.float16, enabled=dev.type == "cuda"):
        out = net(candidates(x, torch.from_numpy(fl).to(dev))).float()
    if strength < 1:
        out = torch.lerp(F.interpolate(x[:, 0], scale_factor=2, mode="bicubic"), out, strength)
    y, cr, cb = out[:, 0], out[:, 1] - 128 / 255, out[:, 2] - 128 / 255
    bgr = torch.stack([y + 1.773 * cb, y - .714 * cr - .344 * cb, y + 1.403 * cr], -1)
    return (bgr.clamp(0, 1) * 255).round().byte().cpu().numpy()


# ---------------------------------------------------------------- video
def restored_frames(net, path, info, start=0.0, dur=None, strength=1.0, batch=4, raw=False):
    """Yield restored frames in order; with raw=True yield (input, restored)."""
    pool = ThreadPoolExecutor(max(2, (os.cpu_count() or 4) // 2))
    q, stop = queue.Queue(4), threading.Event()

    def put(x):
        while not stop.is_set():
            try:
                q.put(x, timeout=.2)
                return True
            except queue.Full:
                pass
        return False

    def produce():
        src = reader(path, info["lw"], LR_H, start, dur, info["fps"])
        try:
            buf, base, todo, ended = {}, 0, [], False  # buf: frame index -> (bgr, ycc, gray)
            n = 0
            while True:
                while not ended and n <= base + RADIUS:
                    f = next(src, None)
                    if f is None:
                        ended = True
                    else:
                        buf[n] = (f, ycc(f), flow_gray(f)); n += 1
                if base >= n:
                    break
                idx = [min(max(base + o, 0), n - 1) for o in OFFSETS]
                todo.append((buf[base][0], np.stack([buf[i][1] for i in idx]),
                             pool.submit(flows, [buf[i][2] for i in idx])))
                buf.pop(base - RADIUS, None)
                base += 1
                if len(todo) == batch or (ended and base >= n):
                    if not put(todo):
                        return
                    todo = []
            put(None)
        except Exception as e:
            put(e)
        finally:
            src.close()

    t = threading.Thread(target=produce, daemon=True); t.start()
    try:
        while (item := q.get()) is not None:
            if isinstance(item, Exception):
                raise item
            out = restore(net, np.stack([i[1] for i in item]), np.stack([i[2].result() for i in item]), strength)
            for i, o in zip(item, out):
                yield (i[0], o) if raw else o
    finally:
        stop.set(); t.join(); pool.shutdown()


def _nvenc():
    r = subprocess.run([FFMPEG, "-v", "error", "-f", "lavfi", "-i", "color=s=640x480:d=0.1", "-c:v", "h264_nvenc",
                        "-f", "null", "-"], stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=NOWIN)
    return r.returncode == 0


def process(net, path, out, height=1080, strength=1.0, start=0.0, dur=None, progress=None, cancel=None):
    """Clean a whole video. Writes to a temporary file first, so `out` is only ever complete."""
    if os.path.abspath(path) == os.path.abspath(out):
        raise ValueError("Ausgabe darf nicht die Originaldatei sein")
    info = probe(path)
    w, h = info["lw"] * 2, LR_H * 2
    ow = round(info["w"] * height / info["h"] / 2) * 2
    total = max(1, round((dur or info["dur"] - start) * info["fps"]))
    enc = ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "19", "-b:v", "0"] if _nvenc() \
        else ["-c:v", "libx264", "-preset", "medium", "-crf", "17"]
    tmp = out + ".part.mp4"
    cmd = [FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(info["fps"]),
           "-i", "-", "-ss", str(start)] + (["-t", str(dur)] if dur else []) + ["-i", path, "-map", "0:v:0", "-map", "1:a:0?",
           "-vf", f"scale={ow}:{height}:flags=lanczos:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p",
           "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
           *enc, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, creationflags=NOWIN)
    n, ok = 0, False
    frames = restored_frames(net, path, info, start, dur, strength)
    try:
        for f in frames:
            if cancel and cancel():
                return None
            p.stdin.write(f.tobytes())
            n += 1
            if progress and n % 10 == 0:
                progress(min(n / total, 1), n)
        p.stdin.close()
        if p.wait() or not n:
            raise RuntimeError("ffmpeg konnte das Video nicht schreiben")
        ok = True
    finally:
        frames.close()
        if not ok:
            p.kill(); p.wait()
            if os.path.exists(tmp):
                os.remove(tmp)
    os.replace(tmp, out)
    return n
