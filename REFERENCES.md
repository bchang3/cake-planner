# References

Papers, course projects and tools the Cake Planner builds on, grouped by feature. Image
sources and licences are listed separately (see [Image credits](#image-credits)).

## Course projects (CS445 Computational Photography, UIUC)

- **Project 2 – Image Quilting.** Texture synthesis and texture transfer (`backend/quilting.py`), used for the
  toothpick groove and for covering the cake with frosting.
- **Project 3 – Gradient-Domain Fusion.** Poisson and mixed-gradient blending (`backend/poisson.py`), used to blend
  the groove into the cake.
- **Project 4 – Image-Based Lighting.** Environment maps and differential rendering, used for 3D object insertion.

## Design overlay (outline extraction and toothpick trace)

1. J. Canny. "A Computational Approach to Edge Detection." *IEEE Transactions on Pattern Analysis and Machine
   Intelligence*, 8(6):679–698, 1986. https://doi.org/10.1109/TPAMI.1986.4767851
   — edge detection for photo-like references.
2. C. Tomasi and R. Manduchi. "Bilateral Filtering for Gray and Color Images." *Proc. ICCV*, 1998.
   https://doi.org/10.1109/ICCV.1998.710815
   — edge-preserving smoothing before edge detection.
3. T. Y. Zhang and C. Y. Suen. "A Fast Parallel Algorithm for Thinning Digital Patterns." *Communications of the
   ACM*, 27(3):236–239, 1984. https://doi.org/10.1145/357994.358023
   — thinning outlines to 1-px centerlines (scikit-image `skeletonize`).
4. A. A. Efros and W. T. Freeman. "Image Quilting for Texture Synthesis and Transfer." *Proc. SIGGRAPH*, 2001.
   https://doi.org/10.1145/383259.383296
   — texture transfer for the groove (and frosting, below).
5. P. Pérez, M. Gangnet and A. Blake. "Poisson Image Editing." *ACM Transactions on Graphics (Proc. SIGGRAPH)*,
   22(3):313–318, 2003. https://doi.org/10.1145/1201775.882269
   — mixed-gradient blending of the groove.

## Frosting and region fill

6. C. Rother, V. Kolmogorov and A. Blake. "GrabCut: Interactive Foreground Extraction Using Iterated Graph Cuts."
   *ACM Transactions on Graphics (Proc. SIGGRAPH)*, 23(3):309–314, 2004. https://doi.org/10.1145/1015706.1015720
   — cake-top mask.
7. Y. Boykov and M.-P. Jolly. "Interactive Graph Cuts for Optimal Boundary & Region Segmentation of Objects in N-D
   Images." *Proc. ICCV*, 2001. https://doi.org/10.1109/ICCV.2001.937505
   — the graph-cut segmentation GrabCut builds on.
8. Efros and Freeman 2001 (ref. 4) — frosting is covered by quilting from an even swatch of a real frosting photo.
9. E. Reinhard, M. Ashikhmin, B. Gooch and P. Shirley. "Color Transfer between Images." *IEEE Computer Graphics and
   Applications*, 21(5):34–41, 2001. https://doi.org/10.1109/38.946629
   — recolouring in a decorrelated colour space (we use CIELAB).
10. H. G. Barrow and J. M. Tenenbaum. "Recovering Intrinsic Scene Characteristics from Images." In *Computer Vision
    Systems*, Academic Press, 1978.
    — the reflectance × shading split behind relighting the frosting with the cake photo's own light.
11. P. W. Holland and R. E. Welsch. "Robust Regression Using Iteratively Reweighted Least-Squares." *Communications
    in Statistics – Theory and Methods*, 6(9):813–827, 1977. https://doi.org/10.1080/03610927708827533
    — robust plane fit of the photo's light gradient.
12. E. H. Land and J. J. McCann. "Lightness and Retinex Theory." *Journal of the Optical Society of America*,
    61(1):1–11, 1971. https://doi.org/10.1364/JOSA.61.000001
    — white-patch estimate of the room light's colour (also used for 3D insertion).
13. J. Immerkær. "Fast Noise Variance Estimation." *Computer Vision and Image Understanding*, 64(2):300–302, 1996.
    https://doi.org/10.1006/cviu.1996.0060
    — matching the frosting's grain to the photo's.
14. G. Sharma, W. Wu and E. N. Dalal. "The CIEDE2000 Color-Difference Formula: Implementation Notes, Supplementary
    Test Data, and Mathematical Observations." *Color Research & Application*, 30(1):21–30, 2005.
    https://doi.org/10.1002/col.20070
    — colour-accuracy metric in `eval_frosting.py`.

## 3D object insertion

15. K. Karsch, V. Hedau, D. Forsyth and D. Hoiem. "Rendering Synthetic Objects into Legacy Photographs." *ACM
    Transactions on Graphics (Proc. SIGGRAPH Asia)*, 30(6), 2011.
    — inserting objects into a single photo with no light probe: light estimated from the image itself.
16. P. Debevec. "Rendering Synthetic Objects into Real Scenes: Bridging Traditional and Image-Based Graphics with
    Global Illumination and High Dynamic Range Photography." *Proc. SIGGRAPH*, 1998.
    https://doi.org/10.1145/280814.280864
    — environment-map lighting and differential rendering, I_final = M·R_obj + (1 − M)(I + c(R − E)).
17. Land and McCann 1971 (ref. 12) — white-patch assumption for the light's brightness and colour.
18. L. Williams. "Casting Curved Shadows on Curved Surfaces." *Proc. SIGGRAPH*, 1978.
    — shadow maps for the objects' self-shadowing.
19. C. Schlick. "An Inexpensive BRDF Model for Physically-based Rendering." *Computer Graphics Forum*, 13(3):233–246,
    1994. https://doi.org/10.1111/1467-8659.1330233
    — Fresnel-weighted reflections (Schlick's approximation).

## Code sources

- `backend/quilting.py` (image quilting / texture transfer) and `backend/poisson.py` (Poisson and mixed-gradient
  blending) are our own implementations from CS445 Projects 2 and 3, adapted for this project (region masks,
  vectorized direct sparse solve).
- The rest of the code was written for this project. No code was copied from other repositories or online sources;
  third-party code is used only through the libraries under [Software](#software).

## Generative AI use

- **Claude Code** (Anthropic; model Claude Opus 5.5) was used as a coding assistant. It wrote or rewrote parts of
  the code under our direction, including:
  - the frontend redesign: the step-by-step render pipeline, panels and Edit/Result views;
  - the frosting method: even-swatch selection and quilting, relighting from the cake photo, room-light tint and
    grain matching;
  - debugging and deployment help (e.g. chunking the 3D insertion's irradiance computation to fix an
    out-of-memory crash on the server);
  - figure-generation scripts, the image credit files and this reference list.

  All AI-written code was reviewed and tested by us, and design decisions, source images and evaluation choices
  were ours.
- No generative AI was used to create images. Every result figure is rendered by this project's code from the
  credited photos.

## Software

- [OpenCV](https://opencv.org/) – GrabCut, Canny, bilateral filter, morphology, colour conversion, remapping.
- [scikit-image](https://scikit-image.org/) – skeletonization, CIEDE2000.
- [NumPy](https://numpy.org/) and [SciPy](https://scipy.org/) – array maths, sparse solver for Poisson blending,
  connected components.
- [FastAPI](https://fastapi.tiangolo.com/) – backend API.
- [Next.js](https://nextjs.org/) and [MUI](https://mui.com/) – frontend.

## Image credits

All third-party images are used only for this class project; see each file for sources, owners and licences.

- Sample cake photos and reference designs: [`frontend/public/samples/CREDITS.md`](frontend/public/samples/CREDITS.md)
- Frosting source photos: [`backend/cake_tops/CREDITS.md`](backend/cake_tops/CREDITS.md)
- Evaluation-only photos: [`backend/eval_photos/CREDITS.md`](backend/eval_photos/CREDITS.md)
