#!/usr/bin/env bun

import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const defaultOutputDir = "generated-mrt-map";
const defaultWebpWidth = 3200;

const palette = new Map(
  Object.entries({
    "#dfeff3": "#121212",
    "#ffffff": "white",
    "#2d2a26": "#E2E2E2",
    "#8d9194": "#939598",
    "#8aa3aa": "#8DA4AC",
    "#718473": "#6F8473",
    "#94d600": "#93D607",
    "#333432": "#383A37",
    "#9d5a18": "#9D5918",
    "#99501d": "#9D5C25",
    "#9e28b5": "#9E26B5",
    "#0056b8": "#0056B8",
    "#ff9f19": "#FF9F10",
    "#00953b": "#00953B",
    "#e1261c": "#E12219",
    "#ec1f26": "#ED2227",
    "#008996": "#008996",
    "#0b1f8f": "#0C1F8F",
    "#004750": "#084750",
    "#ffd141": "#F7D13F",
    "#211d1d": "white",
    "#201d1c": "white",
  }),
);

const colorMatchTolerance = 10;
const primaryRouteStrokeColors = new Set([
  "#0056b8",
  "#00953b",
  "#9d5918",
  "#9e26b5",
  "#e12219",
  "#ff9f10",
]);
const routeCasingExtraWidth = 0.72;

// LEGACY: keyed to path IDs/indices of earlier LTA PDFs. Revised PDFs shift coordinates, IDs,
// transforms and RGB percentages, so do not extend this map for new revisions; use semantic or
// geometric matching and colorMatchTolerance instead.
const pathOverrides = new Map(
  Object.entries({
    path24: "black",
    path146: "black",
    path202: "black",
    path230: "black",
    path234: "black",
    path238: "black",
    path242: "black",
    path246: "black",
    path250: "black",
    path254: "black",
    path258: "black",
    path262: "black",
    path266: "black",
    path270: "black",
    path278: "black",
    path506: "black",
    path534: "black",
    path538: "black",
    path542: "black",
    path546: "black",
    path550: "black",
    path554: "black",
    path558: "black",
    path562: "black",
    path566: "black",
    path570: "black",
    path574: "black",
    path582: "black",
    path590: "black",
    path594: "black",
    path602: "black",
    path606: "black",
    path614: "black",
    path11372: "#121212",
    path12102: "#555555",
    path12106: "black",
    path12110: "black",
    path12114: "black",
    path12116: "#555555",
    path12118: "#555555",
    path12120: "#555555",
    path12122: "#555555",
    path12124: "#555555",
    path12126: "#555555",
    path12128: "#555555",
    path12188: "#555555",
    path12192: "black",
    path12196: "black",
    path12200: "black",
    path12204: "#555555",
    path12208: "black",
    path12212: "black",
    path12216: "black",
    path13380: "black",
    path13566: "black",
    path13630: "black",
    path13634: "black",
    path13662: "black",
    path13690: "black",
    path13694: "black",
    path13698: "black",
    path13702: "black",
    path13706: "black",
    path13710: "black",
    path13714: "black",
    path13718: "black",
    path13722: "black",
    path13726: "black",
    path13730: "black",
    path14284: "#555555",
    path14288: "#555555",
    path14292: "#555555",
    path14296: "#555555",
    path14300: "#555555",
    path14304: "black",
    path14308: "black",
    path14312: "black",
  }),
);

// LEGACY: see pathOverrides above.
const pathIndexOverrides = new Map(
  [
    [1, "black"],
    [32, "black"],
    [46, "black"],
    [53, "black"],
    [54, "black"],
    [55, "black"],
    [56, "black"],
    [57, "black"],
    [58, "black"],
    [59, "black"],
    [60, "black"],
    [61, "black"],
    [62, "black"],
    [63, "black"],
    [65, "black"],
    [122, "black"],
    [129, "black"],
    [130, "black"],
    [131, "black"],
    [132, "black"],
    [133, "black"],
    [134, "black"],
    [135, "black"],
    [136, "black"],
    [137, "black"],
    [138, "black"],
    [139, "black"],
    [141, "black"],
    [143, "black"],
    [144, "black"],
    [146, "black"],
    [147, "black"],
    [149, "black"],
    [2826, "#121212"],
    [3009, "#555555"],
    [3010, "black"],
    [3011, "black"],
    [3012, "black"],
    [3013, "#555555"],
    [3014, "#555555"],
    [3015, "#555555"],
    [3016, "#555555"],
    [3017, "#555555"],
    [3018, "#555555"],
    [3019, "#555555"],
    [3034, "#555555"],
    [3035, "black"],
    [3036, "black"],
    [3037, "black"],
    [3038, "#555555"],
    [3039, "black"],
    [3040, "black"],
    [3041, "black"],
    [3328, "black"],
    [3377, "black"],
    [3393, "black"],
    [3394, "black"],
    [3401, "black"],
    [3408, "black"],
    [3409, "black"],
    [3410, "black"],
    [3411, "black"],
    [3412, "black"],
    [3413, "black"],
    [3414, "black"],
    [3415, "black"],
    [3416, "black"],
    [3417, "black"],
    [3418, "black"],
    [3558, "#555555"],
    [3559, "#555555"],
    [3560, "#555555"],
    [3561, "#555555"],
    [3562, "#555555"],
    [3563, "black"],
    [3564, "black"],
    [3565, "black"],
  ],
);

const frameBorderPathPrefix = "M 404.710938 0 L 0 0 L 0 404.710938 L 404.710938 404.710938 Z";

const pathGeometryOverrides = [
  {
    dPrefix: "M 0.0078125 41.15625 L 404.699219 41.15625 L 404.699219 0 L 0.0078125 0 Z",
    fill: "#000",
  },
];

const pdfActionPanelBounds = {
  minX: 330,
  maxX: 386,
  minY: 342,
  maxY: 390,
};

function usage() {
  console.log(`
Usage:
  bun run generate -- <input.pdf|input.svg> [options]

Options:
  --out-dir <dir>       Output directory. Defaults to "${defaultOutputDir}".
  --name <name>         Output basename. Defaults to the input basename.
  --light <file>        Light SVG filename. Defaults to "<name>_Light Mode.svg".
  --dark <file>         Dark SVG filename. Defaults to "<name>_Dark Mode.svg".
  --webp-width <px>     WebP output width. Defaults to ${defaultWebpWidth}.

PDF conversion requires Poppler's pdftocairo command.

If the input is already an SVG, the script copies it as the light SVG and only
generates the dark SVG.
`);
}

function parseArgs(argv) {
  const args = {};

  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
      continue;
    }

    if (!arg.startsWith("--")) {
      if (args.input) throw new Error(`Unexpected argument: ${arg}`);
      args.input = arg;
      continue;
    }

    const value = argv[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${arg}`);
    }

    if (arg === "--out-dir") args.outDir = value;
    else if (arg === "--name") args.name = value;
    else if (arg === "--light") args.light = value;
    else if (arg === "--dark") args.dark = value;
    else if (arg === "--webp-width") {
      args.webpWidth = Number.parseInt(value, 10);
      if (!Number.isInteger(args.webpWidth) || args.webpWidth <= 0) {
        throw new Error("--webp-width must be a positive integer.");
      }
    }
    else throw new Error(`Unknown option: ${arg}`);

    i += 1;
  }

  return args;
}

async function existsOnPath(command) {
  const result = spawnSync("which", [command], { encoding: "utf8" });
  return result.status === 0;
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", stdio: "pipe" });
  if (result.status !== 0) {
    const detail = [result.stdout, result.stderr].filter(Boolean).join("\n");
    throw new Error(`${command} failed with exit code ${result.status}\n${detail}`);
  }
}

async function convertPdfToSvg(input, output) {
  if (!(await existsOnPath("pdftocairo"))) {
    throw new Error("pdftocairo was not found. Install Poppler with `brew install poppler`, then rerun this script.");
  }

  run("pdftocairo", ["-svg", input, output]);
  await access(output, constants.R_OK);
}

function edgeMaskSvg(width, height, color) {
  return Buffer.from(`
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <path fill="${color}" fill-rule="evenodd" d="M0 0h${width}v${height}H0z M1 1v${height - 2}h${width - 2}V1z"/>
</svg>
`);
}

async function convertSvgToWebp(svgPath, webpPath, width, background) {
  const rendered = await sharp(await readFile(svgPath), { density: 600, limitInputPixels: false })
    .resize({ width })
    .flatten({ background })
    .raw()
    .toBuffer({ resolveWithObject: true });

  await sharp(rendered.data, { raw: rendered.info })
    .composite([{ input: edgeMaskSvg(rendered.info.width, rendered.info.height, background), blend: "over" }])
    .webp({ lossless: true })
    .toFile(webpPath);
}

function replaceColorToken(token) {
  const key = colorKey(token);
  const mapped = palette.get(key);
  if (mapped) return mapped;

  const color = hexChannels(key);
  if (!color) return token;

  let nearest = null;
  for (const [source, replacement] of palette) {
    const candidate = hexChannels(source);
    const distanceSquared = candidate.reduce(
      (total, channel, index) => total + (channel - color[index]) ** 2,
      0,
    );

    if (!nearest || distanceSquared < nearest.distanceSquared) {
      nearest = { distanceSquared, replacement };
    }
  }

  return nearest && nearest.distanceSquared <= colorMatchTolerance ** 2
    ? nearest.replacement
    : token;
}

function hexChannels(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return null;

  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
  ];
}

function colorKey(token) {
  const color = token.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(color)) return color;

  const rgb = color.match(/^rgb\(([^)]+)\)$/);
  if (!rgb) return color;

  const channels = rgb[1].split(",").map((part) => {
    const value = part.trim();
    if (value.endsWith("%")) return Math.round((Number.parseFloat(value) / 100) * 255);
    return Math.round(Number.parseFloat(value));
  });

  if (channels.length !== 3 || channels.some((channel) => !Number.isFinite(channel))) {
    return color;
  }

  return `#${channels
    .map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0"))
    .join("")}`;
}

function replaceColors(svg) {
  return svg.replace(/#[0-9a-fA-F]{6}\b|rgb\([^)]+\)/g, replaceColorToken);
}

function isWhiteColor(color) {
  const key = colorKey(color ?? "");
  return key === "white" || key === "#fff" || key === "#ffffff";
}

function pathStrokeSignature(path) {
  const d = path.match(/\bd="([^"]+)"/)?.[1];
  if (!d) return null;

  return `${d}|${path.match(/\btransform="([^"]+)"/)?.[1] ?? ""}`;
}

function setPathStroke(path, stroke) {
  if (/\bstroke:[^;"']+/.test(path)) {
    return path.replace(/\bstroke:[^;"']+/, `stroke:${stroke}`);
  }

  if (/\bstroke="[^"]+"/.test(path)) {
    return path.replace(/\bstroke="[^"]+"/, `stroke="${stroke}"`);
  }

  return path.replace(/<path\b/, `<path stroke="${stroke}"`);
}

function setPathStrokeWidth(path, width) {
  if (/\bstroke-width:[^;"']+/.test(path)) {
    return path.replace(/\bstroke-width:[^;"']+/, `stroke-width:${width}`);
  }

  if (/\bstroke-width="[^"]+"/.test(path)) {
    return path.replace(/\bstroke-width="[^"]+"/, `stroke-width="${width}"`);
  }

  return path.replace(/<path\b/, `<path stroke-width="${width}"`);
}

function addRouteCasings(svg) {
  const paths = svg.match(/<path\b[\s\S]*?\/>/g) ?? [];
  const existingWhiteStrokes = new Set(
    paths
      .filter((path) => isWhiteColor(path.match(/\bstroke="([^"]+)"/)?.[1]))
      .map(pathStrokeSignature)
      .filter(Boolean),
  );

  return svg.replace(/<path\b[\s\S]*?\/>/g, (path) => {
    const stroke = path.match(/\bstroke="([^"]+)"/)?.[1];
    const strokeWidth = Number.parseFloat(path.match(/\bstroke-width="([^"]+)"/)?.[1]);
    const signature = pathStrokeSignature(path);
    if (
      !stroke ||
      !primaryRouteStrokeColors.has(colorKey(stroke)) ||
      !Number.isFinite(strokeWidth) ||
      strokeWidth < 0.9 ||
      !signature ||
      existingWhiteStrokes.has(signature)
    ) {
      return path;
    }

    let casing = setPathStroke(path, "white");
    casing = setPathStrokeWidth(casing, (strokeWidth + routeCasingExtraWidth).toFixed(3));
    casing = casing.replace(/<path\b/, '<path data-mrt-route-casing="true"');
    return `${casing}\n${path}`;
  });
}

function removeExposedDarkModeArtifacts(svg) {
  return svg.replace(/<path\b[\s\S]*?\/>/g, (path) => {
    const stroke = path.match(/\bstroke="([^"]+)"/)?.[1];
    const strokeWidth = Number.parseFloat(path.match(/\bstroke-width="([^"]+)"/)?.[1]);
    const transform = path.match(/\btransform="matrix\(([^)]+)\)"/)?.[1];
    const transformValues = transform
      ? [...transform.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)].map((match) =>
          Number.parseFloat(match[0]),
        )
      : [];
    const bounds = pathBounds(path);
    const width = bounds ? bounds.maxX - bounds.minX : Number.POSITIVE_INFINITY;
    const height = bounds ? bounds.maxY - bounds.minY : 0;
    const originX = transformValues[4];
    const originY = transformValues[5];
    const isExposedPasirRisHairline =
      isWhiteColor(stroke) &&
      strokeWidth >= 0.2 &&
      strokeWidth <= 0.35 &&
      width <= 0.05 &&
      height >= 3 &&
      height <= 5 &&
      originX >= 325 &&
      originX <= 333 &&
      originY >= 150 &&
      originY <= 162;

    return isExposedPasirRisHairline ? "" : path;
  });
}

function setPathFill(path, fill) {
  if (/\bfill:[^;"']+/.test(path)) {
    return path.replace(/\bfill:[^;"']+/, `fill:${fill}`);
  }

  if (/\bfill="[^"]+"/.test(path)) {
    return path.replace(/\bfill="[^"]+"/, `fill="${fill}"`);
  }

  return path.replace(/<path\b/, `<path fill="${fill}"`);
}

function pathGeometryOverride(path) {
  const d = path.match(/\bd="([^"]+)"/)?.[1];
  const fill = path.match(/\bfill="([^"]+)"/)?.[1] ?? path.match(/\bfill:([^;" ]+)/)?.[1];
  if (!d || !fill) return null;

  const exactOverride = pathGeometryOverrides.find((override) => d.startsWith(override.dPrefix));
  if (exactOverride) return exactOverride.fill;

  const bounds = pathBounds(path);
  if (isMapHeaderBounds(bounds)) return "#000";
  if (!bounds) return null;

  const channels = hexChannels(colorKey(fill));
  const isNearWhite = channels?.every((channel) => channel >= 245);
  const isDarkNeutral =
    channels &&
    Math.max(...channels) <= 65 &&
    Math.max(...channels) - Math.min(...channels) <= 15;
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const area = width * height;

  const isSentosaBackdrop =
    isNearWhite &&
    bounds.minX >= 80 &&
    bounds.maxX <= 300 &&
    bounds.minY >= 280 &&
    bounds.maxY <= 350 &&
    width >= 40 &&
    height >= 10 &&
    height <= 30 &&
    area >= 500 &&
    area <= 2000;
  if (isSentosaBackdrop) return "black";

  const isLegendBadge =
    isDarkNeutral &&
    bounds.minX >= 10 &&
    bounds.maxX <= 80 &&
    bounds.minY >= 300 &&
    bounds.maxY <= 350 &&
    width >= 20 &&
    width <= 40 &&
    height >= 10 &&
    height <= 20;
  if (isLegendBadge) return "#121212";

  const isUnderConstructionBadge =
    isDarkNeutral &&
    bounds.minX >= 280 &&
    bounds.maxX <= 380 &&
    bounds.minY >= 150 &&
    bounds.maxY <= 280 &&
    width >= 15 &&
    width <= 30 &&
    height >= 5 &&
    height <= 12;
  if (isUnderConstructionBadge) return "black";

  return null;
}

function pathBounds(path) {
  const d = path.match(/\bd="([^"]+)"/)?.[1];
  if (!d) return null;

  const numbers = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number.parseFloat(match[0]));
  const xs = [];
  const ys = [];

  for (let i = 0; i < numbers.length - 1; i += 2) {
    xs.push(numbers[i]);
    ys.push(numbers[i + 1]);
  }

  if (!xs.length) return null;

  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

function isInsidePdfActionPanel(bounds) {
  return (
    bounds.minX >= pdfActionPanelBounds.minX &&
    bounds.maxX <= pdfActionPanelBounds.maxX &&
    bounds.minY >= pdfActionPanelBounds.minY &&
    bounds.maxY <= pdfActionPanelBounds.maxY
  );
}

function isMapHeaderBounds(bounds) {
  if (!bounds) return false;

  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  return (
    width >= 350 &&
    height / width >= 0.08 &&
    height / width <= 0.14 &&
    Math.abs(bounds.minX) <= 2 &&
    Math.abs(bounds.minY) <= 2
  );
}

function applyPathOverrides(svg) {
  let fillPathIndex = 0;

  return svg.replace(/<path\b[\s\S]*?\/>/g, (path) => {
    const hasFill = /\bfill(?::|=)/.test(path);
    const id = path.match(/\bid="([^"]+)"/)?.[1];
    const fill =
      (id ? pathOverrides.get(id) : null) ??
      pathGeometryOverride(path) ??
      (hasFill ? pathIndexOverrides.get(fillPathIndex) : null);
    if (hasFill) fillPathIndex += 1;
    if (!fill) return path;

    return setPathFill(path, fill);
  });
}

function removeFrameBorderVector(svg) {
  return svg.replace(/<path\b[\s\S]*?\/>/g, (path) => {
    const d = path.match(/\bd="([^"]+)"/)?.[1];
    if (!d) return path;

    const isExactMatch = d.startsWith(frameBorderPathPrefix);
    const bounds = pathBounds(path);
    const width = bounds ? bounds.maxX - bounds.minX : 0;
    const height = bounds ? bounds.maxY - bounds.minY : 0;
    const closedSubpathCount = d.match(/(?:^|\s)[Zz](?=\s|$)/g)?.length ?? 0;
    const isFullPageBorder =
      width >= 350 &&
      height >= 350 &&
      Math.abs(width - height) <= Math.max(width, height) * 0.02 &&
      (/\bstroke="[^"]+"/.test(path) || closedSubpathCount >= 2);

    if (!isExactMatch && !isFullPageBorder) return path;

    return "";
  });
}

function addSvgBackground(svg, fill) {
  const escapedFill = fill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const backgroundPattern = new RegExp(
    `<rect\\b[^>]*\\bwidth=["']100%["'][^>]*\\bheight=["']100%["'][^>]*\\bfill=["']${escapedFill}["']`,
    "i",
  );

  if (backgroundPattern.test(svg)) return svg;

  return svg.replace(/(<svg\b[^>]*>)/, `$1\n  <rect width="100%" height="100%" fill="${fill}"/>`);
}

function removePdfActionPanelVectors(svg) {
  let cleaned = svg.replace(/<path\b[\s\S]*?\/>/g, (path) => {
    const bounds = pathBounds(path);
    if (!bounds || !isInsidePdfActionPanel(bounds)) return path;
    return "";
  });

  cleaned = cleaned.replace(/<use\b[^>]*\/>/g, (use) => {
    const x = Number.parseFloat(use.match(/\bx="([^"]+)"/)?.[1]);
    const y = Number.parseFloat(use.match(/\by="([^"]+)"/)?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return use;

    const point = { minX: x, maxX: x, minY: y, maxY: y };
    return isInsidePdfActionPanel(point) ? "" : use;
  });

  return cleaned;
}

function removePdfQrCodes(svg) {
  let cleaned = svg;
  const maskIds = new Set();
  const imageIds = new Set();

  const removeQrGroup = (match, maskId, use) => {
    const imageId = use.match(/\bxlink:href="#(source-\d+)"/)?.[1];
    const transform = use.match(/\btransform="([^"]+)"/)?.[1];
    const numbers = transform
      ? [...transform.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)].map((number) => Number.parseFloat(number[0]))
      : [];
    const origin = numbers.length === 6 ? { x: numbers[4], y: numbers[5] } : null;
    const isInActionPanel = origin && isInsidePdfActionPanel({
      minX: origin.x,
      maxX: origin.x,
      minY: origin.y + 2,
      maxY: origin.y + 2,
    });

    if (!imageId || !isInActionPanel) return match;

    maskIds.add(maskId);
    imageIds.add(imageId);
    return "";
  };

  cleaned = cleaned.replace(
    /\n?<g\s+clip-path="url\(#clip-\d+\)">\s*<g\s+mask="url\(#(mask-\d+)\)">\s*(<use\b[^>]*\/>)[\s]*<\/g>\s*<\/g>/g,
    removeQrGroup,
  );

  cleaned = cleaned.replace(
    /\n?<g\s+mask="url\(#(mask-\d+)\)">\s*(<use\b[^>]*\/>)[\s]*<\/g>/g,
    removeQrGroup,
  );

  for (const maskId of maskIds) {
    const maskPattern = new RegExp(`\\n?<mask\\s+id="${maskId}">[\\s\\S]*?</mask>`, "g");
    cleaned = cleaned.replace(maskPattern, (mask) => {
      for (const match of mask.matchAll(/xlink:href="#(source-\d+)"/g)) {
        imageIds.add(match[1]);
      }
      return "";
    });
  }

  for (const imageId of imageIds) {
    cleaned = cleaned.replace(new RegExp(`\\n?<image\\b(?=[^>]*\\bid="${imageId}")[^>]*/>`, "g"), "");
  }

  return cleaned;
}

function darkenSvg(svg) {
  let dark = replaceColors(applyPathOverrides(svg));
  dark = addRouteCasings(dark);
  dark = removeExposedDarkModeArtifacts(dark);

  dark = dark.replace(/<svg\b([^>]*)>/, (match, attrs) => {
    if (/\sfill=/.test(attrs)) return match;
    return `<svg${attrs} fill="none">`;
  });

  dark = addSvgBackground(dark, "black");

  return dark;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.input) {
    usage();
    process.exit(args.help ? 0 : 1);
  }

  const input = resolve(args.input);
  await access(input, constants.R_OK);

  const inputExt = extname(input).toLowerCase();
  if (![".pdf", ".svg"].includes(inputExt)) {
    throw new Error("Input must be a PDF or SVG file.");
  }

  const outDir = resolve(args.outDir ?? defaultOutputDir);
  const name = args.name ?? basename(input, inputExt);
  const lightPath = resolve(outDir, args.light ?? `${name}_Light Mode.svg`);
  const darkPath = resolve(outDir, args.dark ?? `${name}_Dark Mode.svg`);
  const webpDir = resolve(outDir, "webp");
  const webpWidth = args.webpWidth ?? defaultWebpWidth;
  const lightWebpPath = resolve(webpDir, `${basename(lightPath, extname(lightPath))}.webp`);
  const darkWebpPath = resolve(webpDir, `${basename(darkPath, extname(darkPath))}.webp`);

  await mkdir(outDir, { recursive: true });
  await mkdir(webpDir, { recursive: true });

  if (inputExt === ".pdf") {
    await convertPdfToSvg(input, lightPath);
  } else if (input !== lightPath) {
    await writeFile(lightPath, await readFile(input, "utf8"));
  }

  let lightSvg = await readFile(lightPath, "utf8");
  lightSvg = removeFrameBorderVector(lightSvg);

  if (inputExt === ".pdf") {
    lightSvg = removePdfQrCodes(lightSvg);
  }

  let darkSvg = darkenSvg(lightSvg);

  if (inputExt === ".pdf") {
    lightSvg = removePdfActionPanelVectors(lightSvg);
    darkSvg = removePdfActionPanelVectors(darkSvg);
  }

  lightSvg = addSvgBackground(lightSvg, "white");

  await writeFile(lightPath, lightSvg);
  await writeFile(darkPath, darkSvg);
  await convertSvgToWebp(lightPath, lightWebpPath, webpWidth, "white");
  await convertSvgToWebp(darkPath, darkWebpPath, webpWidth, "black");

  if (/<image\b/i.test(lightSvg)) {
    console.warn(
      "Warning: the light SVG contains embedded raster <image> nodes. Palette mapping cannot recolor pixels inside those images.",
    );
  }

  console.log(`Light SVG: ${lightPath}`);
  console.log(`Dark SVG:  ${darkPath}`);
  console.log(`Light WebP: ${lightWebpPath}`);
  console.log(`Dark WebP:  ${darkWebpPath}`);
  if (inputExt === ".pdf") console.log("PDF converter: pdftocairo");
}

// Guarded so `bun test` can import the exported passes without running the CLI.
if (import.meta.main) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

export {
  addRouteCasings,
  darkenSvg,
  removeExposedDarkModeArtifacts,
  removeFrameBorderVector,
  removePdfActionPanelVectors,
  removePdfQrCodes,
  replaceColors,
};
