"""
Mixed-gradient Poisson blending, ported from CS445 Project 3 (Gradient Domain Fusion).

Changes from the notebook version:
- The sparse system is built with vectorized numpy instead of a per-pixel loop,
  and solved with a direct sparse factorization of the normal equations
  (A^T A v = A^T b) rather than lsqr. Same least-squares solution, much faster.
- The source/target gradient choice is made per channel, so colour images work
  (the notebook's `np.abs(s_grad) > np.abs(t_grad)` is ambiguous for 3-vectors).
- Source and target are the same size (no `bg_ul` offset): callers crop first.
"""

import numpy as np
import scipy.sparse
import scipy.sparse.linalg

NEIGHBOURS = ((0, 1), (0, -1), (1, 0), (-1, 0))


def mixed_blend(source, mask, target):
    """
    Blend `source` into `target` inside `mask`, keeping at every pixel whichever of the
    source/target gradients is stronger.

    :param source: HxW or HxWxC image; must be valid one pixel outside the mask too
    :param mask: HxW bool, pixels to solve for
    :param target: HxW or HxWxC image, same size as source
    :return: float64 image, same shape as target
    """
    s = source.astype(np.float64)
    t = target.astype(np.float64)
    gray = s.ndim == 2
    if gray:
        s, t = s[:, :, None], t[:, :, None]

    # pad so every masked pixel has 4 in-bounds neighbours
    s = np.pad(s, ((1, 1), (1, 1), (0, 0)), mode="edge")
    t = np.pad(t, ((1, 1), (1, 1), (0, 0)), mode="edge")
    mask = np.pad(mask.astype(bool), 1, mode="constant", constant_values=False)

    ys, xs = np.nonzero(mask)
    n = len(ys)
    if n == 0:
        out = t[1:-1, 1:-1]
        return out[:, :, 0] if gray else out

    im2var = -np.ones(mask.shape, dtype=np.int64)
    im2var[ys, xs] = np.arange(n)
    var = np.arange(n)

    rows, cols, vals, bs = [], [], [], []
    for k, (dy, dx) in enumerate(NEIGHBOURS):
        ny, nx = ys + dy, xs + dx
        eq = k * n + var

        s_grad = s[ys, xs] - s[ny, nx]
        t_grad = t[ys, xs] - t[ny, nx]
        grad = np.where(np.abs(s_grad) > np.abs(t_grad), s_grad, t_grad)

        inside = mask[ny, nx]
        # v_i - v_j = grad      (neighbour unknown)
        # v_i       = grad + t_j (neighbour is fixed boundary)
        rows += [eq, eq[inside]]
        cols += [var, im2var[ny[inside], nx[inside]]]
        vals += [np.ones(n), -np.ones(inside.sum())]
        bs.append(grad + np.where(inside[:, None], 0.0, t[ny, nx]))

    A = scipy.sparse.csr_matrix(
        (np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(4 * n, n)
    )
    b = np.concatenate(bs)

    AtA = (A.T @ A).tocsc()
    solve = scipy.sparse.linalg.factorized(AtA)
    Atb = A.T @ b

    out = t.copy()
    for c in range(s.shape[2]):
        out[ys, xs, c] = solve(Atb[:, c])

    out = out[1:-1, 1:-1]
    return out[:, :, 0] if gray else out
