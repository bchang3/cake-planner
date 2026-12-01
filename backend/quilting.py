"""
Image quilting / texture transfer, ported from CS445 Project 2 (Efros & Freeman).

Changes from the notebook version:
- `cut` is inlined from the course utils.py.
- `texture_transfer` takes an optional `region` mask. Grid cells that don't
  touch the region are skipped, and the overlap constraint only applies to
  neighbours that were actually filled. This lets
  us synthesize only along a thin traced outline instead of the whole
  bounding box, which matters a lot on a small server.
- Only what texture transfer needs is kept: random/simple quilting, quilt_cut,
  iterative transfer (and its `prev` argument) and debug plotting are dropped.
"""

import math

import cv2
import numpy as np


def cut(err_patch):
    """
    Compute the minimum path from the left to right side of the patch
    (from the CS445 course utils.py).

    :param err_patch: numpy.ndarray    cost of cutting through each pixel
    :return: numpy.ndarray             a 0-1 mask that indicates which pixels should be on either side of the cut
    """
    padding = np.expand_dims(np.ones(err_patch.shape[1]).T * 1e10, 0)
    err_patch = np.concatenate((padding, err_patch, padding), axis=0)
    h, w = err_patch.shape
    path = np.zeros([h, w], dtype="int")
    cost = np.zeros([h, w])
    cost[:, 0] = err_patch[:, 0]
    cost[0, :] = err_patch[0, :]
    cost[cost.shape[0] - 1, :] = err_patch[err_patch.shape[0] - 1, :]

    for x in range(1, w):
        tmp = np.vstack((cost[0 : h - 2, x - 1], cost[1 : h - 1, x - 1], cost[2:h, x - 1]))
        mi = tmp.argmin(axis=0)
        path[1 : h - 1, x] = np.arange(1, h - 1, 1).T + mi
        cost[1 : h - 1, x] = cost[path[1 : h - 1, x] - 1, x - 1] + err_patch[1 : h - 1, x]

    path = path[1 : path.shape[0] - 1, :] - 1
    cost = cost[1 : cost.shape[0] - 1, :]

    mask = np.zeros(path.shape, dtype="int")
    best_path = np.zeros(path.shape[1], dtype="int")
    best_path[len(best_path) - 1] = np.argmin(cost[:, cost.shape[1] - 1]) + 1
    mask[0 : best_path[best_path.shape[0] - 1], mask.shape[1] - 1] = 1
    for x in range(best_path.size - 1, 0, -1):
        best_path[x - 1] = path[best_path[x] - 1, x]
        mask[: best_path[x - 1], x - 1] = 1
    mask ^= 1
    return mask


def ssd_patch(template, mask, image):
    cost = np.zeros(image.shape[:2])
    for c in range(image.shape[2]):
        T, I = template[:, :, c], image[:, :, c]
        cost += ((mask * T) ** 2).sum() - 2 * cv2.filter2D(I, -1, mask * T) + cv2.filter2D(I**2, -1, mask)
    return cost


def choose_sample(cost, patch_size, tol):
    half_patch = patch_size // 2
    height, width = cost.shape

    options = cost[half_patch : height - half_patch, half_patch : width - half_patch]

    pool = np.argsort(options, axis=None)[: int(tol)]
    sample_idx = np.random.choice(pool)

    w = options.shape[1]
    y = sample_idx // w
    x = sample_idx % w

    return y + half_patch, x + half_patch


def customized_cut(bndcost, overlap, top, left):
    mask1 = np.ones(bndcost.shape, dtype=bool)
    mask2 = np.ones(bndcost.shape, dtype=bool)

    if top:
        mask1[:overlap, :] = cut(bndcost[:overlap, :])
    if left:
        mask2[:, :overlap] = cut(bndcost[:, :overlap].T).T

    return np.logical_and(mask1, mask2)


def get_bndcost(template, patch):
    return ((template - patch) ** 2).sum(axis=2)


def get_luminance(image):
    img = image.astype(np.float64)
    if img.ndim == 2:
        return img[:, :, None]
    return img.mean(axis=2, keepdims=True)


def get_transfer_cost(overlap_cost, corr_cost, alpha):
    return alpha * overlap_cost + (1 - alpha) * corr_cost


def texture_transfer(sample, patch_size, overlap, tol, target, alpha, region=None):
    """
    Samples square patches of size patchsize from sample using seam finding, guided by target,
    in order to create an output image the size of target.
    :param sample: numpy.ndarray
    :param target: numpy.ndarray     guidance image (only its luminance is used)
    :param patch_size: int
    :param overlap: int
    :param tol: float
    :param alpha: float
    :param region: numpy.ndarray     optional bool mask (target size); cells not touching it are skipped
    :return: numpy.ndarray
    """
    img = sample.astype(np.float64)  # handle overflow
    is_grayscale = img.ndim == 2
    if is_grayscale:
        img = img[:, :, None]

    sample_corr = get_luminance(sample)
    target_corr = get_luminance(target)

    out_height, out_width = target.shape[:2]
    half_patch = patch_size // 2

    interval = patch_size - overlap

    n_rows = math.ceil((out_height - overlap) / interval)
    n_cols = math.ceil((out_width - overlap) / interval)
    ceil_height = n_rows * interval + overlap
    ceil_width = n_cols * interval + overlap

    out = np.zeros((ceil_height, ceil_width, img.shape[2]))

    # add padding
    padding = ((0, ceil_height - out_height), (0, ceil_width - out_width), (0, 0))
    target_corr = np.pad(target_corr, padding, mode="edge")
    full_mask = np.ones((patch_size, patch_size))

    if region is not None:
        region = np.pad(region.astype(bool), padding[:2], mode="constant")
    filled = np.zeros((n_rows, n_cols), dtype=bool)

    for i in range(n_rows):
        for j in range(n_cols):
            y_top, x_left = i * interval, j * interval

            if region is not None and not region[y_top : y_top + patch_size, x_left : x_left + patch_size].any():
                continue
            filled[i, j] = True
            top = i > 0 and filled[i - 1, j]
            left = j > 0 and filled[i, j - 1]

            template = out[y_top : y_top + patch_size, x_left : x_left + patch_size]
            target_patch = target_corr[y_top : y_top + patch_size, x_left : x_left + patch_size]

            mask = np.zeros((patch_size, patch_size))
            if top:
                mask[:overlap, :] = 1
            if left:
                mask[:, :overlap] = 1

            overlap_cost = ssd_patch(template, mask, img)
            corr_cost = ssd_patch(target_patch, full_mask, sample_corr)

            cost = get_transfer_cost(overlap_cost, corr_cost, alpha)

            center_y, center_x = choose_sample(cost, patch_size, tol)
            sample_y, sample_x = center_y - half_patch, center_x - half_patch
            patch = img[sample_y : sample_y + patch_size, sample_x : sample_x + patch_size]

            bndcost = get_bndcost(template, patch)
            seam_mask = customized_cut(bndcost, overlap, top=top, left=left)

            out[y_top : y_top + patch_size, x_left : x_left + patch_size] = np.where(seam_mask[:, :, None], patch, template)

    # crop and convert back
    out = out[:out_height, :out_width]
    if is_grayscale:
        out = out[:, :, 0]
    return out.astype(sample.dtype)

