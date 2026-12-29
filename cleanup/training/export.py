"""Turns the trained network (model.pt) into cleanup/model.onnx, which Quad Sync runs on any graphics card.
  python export.py model.pt model.onnx
The motion search of the training (OpenCV DIS) is replaced by one that runs inside the network file."""
import sys
import torch, torch.nn as nn, torch.nn.functional as F
import core


def shrink(x):
    return F.avg_pool2d(x, 2)


def warp(x, flow):
    """Moves x along flow (pixels)."""
    h, w = x.shape[2], x.shape[3]
    ys = torch.arange(h, device=x.device, dtype=x.dtype).view(1, h, 1).expand(1, h, w)
    xs = torch.arange(w, device=x.device, dtype=x.dtype).view(1, 1, w).expand(1, h, w)
    g = torch.stack([(xs + flow[:, 0]) * (2 / (w - 1)) - 1, (ys + flow[:, 1]) * (2 / (h - 1)) - 1], -1)
    return F.grid_sample(x, g, mode="bilinear", align_corners=True, padding_mode="border")


def box(x, r):
    return F.avg_pool2d(F.pad(x, (r, r, r, r), mode="replicate"), 2 * r + 1, 1)


class Motion(nn.Module):
    """Dense pyramid search (Lucas-Kanade), a -> b, both (N,1,h,w) in 0..1."""

    def __init__(s, levels=4, steps=(10, 8, 5, 3), r=3, hp=8, lim=.06, st=1.5, reg=1e-4, sm=2, pick=4):
        super().__init__()
        s.levels, s.steps, s.r, s.hp, s.lim, s.st, s.reg, s.sm, s.pick = levels, steps, r, hp, lim, st, reg, sm, pick

    def forward(s, a, b):
        pa, pb = [a], [b]
        for _ in range(s.levels - 1):
            pa.append(shrink(pa[-1])); pb.append(shrink(pb[-1]))
        flow = torch.cat([pa[-1], pa[-1]], 1) * 0
        for n, (i, j) in enumerate(zip(pa[::-1], pb[::-1])):
            if n:
                flow = F.interpolate(flow, scale_factor=2, mode="bilinear", align_corners=False) * 2
            i = i - box(i, s.hp) if s.hp else i; j = j - box(j, s.hp) if s.hp else j  # brightness jumps must not look like movement
            p = F.pad(i, (1, 1, 1, 1), mode="replicate")
            gx, gy = (p[:, :, 1:-1, 2:] - p[:, :, 1:-1, :-2]) / 2, (p[:, :, 2:, 1:-1] - p[:, :, :-2, 1:-1]) / 2
            m = box(torch.cat([gx * gx, gx * gy, gy * gy], 1), s.r)
            xx, xy, yy = m[:, :1] + s.reg, m[:, 1:2], m[:, 2:] + s.reg
            det = xx * yy - xy * xy
            start = flow
            for _ in range(s.steps[n]):
                d = (warp(j, flow) - i).clamp(-s.lim, s.lim)
                e = box(torch.cat([gx * d, gy * d], 1), s.r)
                step = torch.cat([yy * e[:, :1] - xy * e[:, 1:], xx * e[:, 1:] - xy * e[:, :1]], 1) / det
                flow = box(flow - step.clamp(-s.st, s.st), s.sm)
            if s.pick:  # keeps a result only where it explains the picture better than what was known before
                cost = lambda f: box((warp(j, f) - i).abs(), s.pick)
                still = flow * 0
                was, new, none = cost(start), cost(flow), cost(still)
                best = torch.where(new < was, flow, start)
                flow = box(torch.where(none < torch.minimum(new, was) * .8, still, best), 1)
        return flow


def median7(x):
    v = list(x.unbind(1))
    def s(i, j):
        v[i], v[j] = torch.minimum(v[i], v[j]), torch.maximum(v[i], v[j])
    for i, j in ((0, 5), (0, 3), (1, 6), (2, 4), (0, 1), (3, 5), (2, 6), (2, 3), (3, 6), (4, 5), (1, 4), (1, 3), (3, 4)):
        s(i, j)
    return v[3]


class Double(nn.Module):
    """Bicubic enlargement by 2 as a convolution, the same as F.interpolate(mode="bicubic")."""

    def __init__(s, c=3):
        super().__init__()
        s.c = c
        with torch.no_grad():
            d = torch.zeros(1, 1, 11, 11); d[0, 0, 5, 5] = 1
            u = F.interpolate(d, scale_factor=2, mode="bicubic", align_corners=False)[0, 0]
        k = torch.stack([torch.stack([torch.stack([u[10 - 2 * (y - 2) + py, 10 - 2 * (x - 2) + px] for x in range(5)]) for y in range(5)]) for py in (0, 1) for px in (0, 1)])
        s.register_buffer("k", k[:, None].repeat(c, 1, 1, 1))

    def forward(s, x):
        return F.pixel_shuffle(F.conv2d(F.pad(x, (2, 2, 2, 2), mode="replicate"), s.k.to(x.dtype), groups=s.c), 2)


class Clean(nn.Module):
    """frames: seven pictures (7,H,W,3) RGB bytes in the order of core.OFFSETS; answers the clean one (2H,2W,3) RGB bytes."""

    def __init__(s, net, half=True, motion=None):
        super().__init__()
        s.net, s.half, s.motion, s.up = net.half() if half else net, half, motion or Motion(), Double()
        s.register_buffer("rgb", torch.tensor([[.299, .587, .114], [.5, -.418688, -.081312], [-.168736, -.331264, .5]]))

    def flows(s, y):
        g = shrink(y)
        a = torch.cat([g[:1], g[:1], g[:1], g[:1], g[:1], g[:1], g[1:2]]); b = torch.cat([g[1:], g[2:3]])
        return s.motion(a, b)

    def forward(s, frames, flow=None):
        x = frames.permute(0, 3, 1, 2).float() / 255
        y = F.conv2d(x, s.rgb[:, :, None, None].to(x.dtype))
        y = y + torch.tensor([0, 128 / 255, 128 / 255], dtype=y.dtype, device=y.device).view(1, 3, 1, 1)
        f = s.flows(y[:, :1]) if flow is None else flow
        f = F.interpolate(f, scale_factor=2, mode="bilinear", align_corners=False) * 2
        mid = f[6:]
        al = warp(torch.cat([y[1:], y[1:3]]), torch.cat([f[:6], -mid / 2, mid / 2]))
        c = torch.cat([y[:1], al, median7(torch.cat([y[:1], al[:6]])[None])])  # 10 pictures of the same moment
        n, h, w = 10, c.shape[2], c.shape[3]
        i = (c - .5).reshape(1, 30, h, w)
        net = s.net
        i = i.half() if s.half else i
        x0 = net.inp(i); x1 = net.d1(x0)
        z = net.r1(F.pixel_shuffle(net.u1(net.d2(x1)), 2) + x1)
        z = net.r0(F.pixel_shuffle(net.u0(z), 2) + x0)
        wt = F.pixel_shuffle(net.wt(z), 2).float().reshape(2, n, h, w).softmax(1)
        luma = (wt[:1] * c[:, 0][None]).sum(1, keepdim=True)
        chroma = (wt[1][:, None] * c[:, 1:]).sum(0, keepdim=True)
        o = s.up(torch.cat([luma, chroma], 1)) + F.pixel_shuffle(net.hr(z), 4).float()
        l, cr, cb = o[:, :1], o[:, 1:2] - 128 / 255, o[:, 2:] - 128 / 255
        return (torch.cat([l + 1.403 * cr, l - .714 * cr - .344 * cb, l + 1.773 * cb], 1) * 255).round().clamp(0, 255).byte()[0].permute(1, 2, 0)


if __name__ == "__main__":
    net = core.Net().eval(); net.load_state_dict(torch.load(sys.argv[1], map_location="cpu", weights_only=True))
    m = Clean(net).cuda().eval()
    with torch.inference_mode():
        torch.onnx.export(m, (torch.zeros(7, 480, 640, 3, dtype=torch.uint8).cuda(),), sys.argv[2], input_names=["frames"], output_names=["clean"],
                          dynamic_axes={"frames": {1: "h", 2: "w"}}, opset_version=17, dynamo=False)
