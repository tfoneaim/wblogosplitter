/**
 * Every tuning threshold of the splitter, in one place. They are exported so
 * that callers can show them and tests can reason about them; changing one
 * changes which logos split, so each change needs a test that shows why.
 */

/** A pixel counts as part of the logo at this alpha value (0–255) or above. */
export const ALPHA_THRESHOLD = 16;

/** Shapes smaller than this fraction of the image area are noise (dots, specks). */
export const NOISE_AREA_FRACTION = 0.0005; // 0.05 %

/**
 * Two shapes join the same group when the horizontal gap between their boxes
 * is below this multiple of the median shape height.
 */
export const CLUSTER_GAP_FACTOR = 0.6;

/** A group needs at least this many shapes to read as lettering. */
export const WORDMARK_MIN_COMPONENTS = 3;

/**
 * Relative spread of letter heights (standard deviation divided by the median)
 * below which a row of shapes looks like type. Real type is uneven (capitals,
 * ascenders, descenders), so this is set well above idealised glyph rows.
 */
export const WORDMARK_HEIGHT_VAR_MAX = 0.5;

/**
 * Shapes shorter than this fraction of a group's median height are diacritics
 * (i-dots, accents). They are left out of the height and baseline measurements,
 * so one dot cannot make clean lettering look ragged.
 */
export const WORDMARK_BODY_HEIGHT_FRACTION = 0.5;

/** An icon's box aspect ratio (width / height) should sit inside this window. */
export const ICON_ASPECT_MIN = 0.5;
export const ICON_ASPECT_MAX = 2.0;

/**
 * A shape at the left or right end of a single group is peeled off as the icon
 * when it is at least this many times taller than the median of the rest.
 */
export const ICON_OUTLIER_HEIGHT_FACTOR = 1.8;

/** Both parts must reach this confidence for a split. */
export const SPLIT_CONFIDENCE_MIN = 0.7;

/** Padding added to each side of a crop box, as a fraction of the box's size. */
export const CROP_PADDING_FRACTION = 0.02;

/** Longer edge, in pixels, of the raster the analysis runs on. */
export const ANALYSIS_LONG_EDGE = 1024;
