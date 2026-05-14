#!/usr/bin/env bun

import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const defaultOutputDir = "generated-mrt-map";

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

const pathGeometryOverrides = [
  {
    dPrefix: "M 0.0078125 41.15625 L 404.699219 41.15625 L 404.699219 0 L 0.0078125 0 Z",
    fill: "#000",
  },
];

const pdfActionPanelBounds = {
  minX: 331,
  maxX: 386,
  minY: 343,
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

function replaceColorToken(token) {
  const mapped = palette.get(colorKey(token));
  return mapped ?? token;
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
  if (!d) return null;

  return pathGeometryOverrides.find((override) => d.startsWith(override.dPrefix))?.fill ?? null;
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

function removePdfActionPanelVectors(svg) {
  return svg.replace(/<path\b[\s\S]*?\/>/g, (path) => {
    const bounds = pathBounds(path);
    if (!bounds || !isInsidePdfActionPanel(bounds)) return path;
    return "";
  });
}

function removePdfQrCodes(svg) {
  const qrTransforms = [
    "matrix(0.238683, 0, 0, 0.239269, 367.409923, 342.795167)",
    "matrix(0.238683, 0, 0, 0.239269, 336.608912, 342.795167)",
  ];

  let cleaned = svg;
  const maskIds = new Set();
  const imageIds = new Set();

  for (const transform of qrTransforms) {
    const escapedTransform = transform.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    cleaned = cleaned.replace(
      new RegExp(
        `\\n?<g\\s+clip-path="url\\(#clip-\\d+\\)">\\s*<g\\s+mask="url\\(#(mask-\\d+)\\)">\\s*<use\\s+xlink:href="#(source-\\d+)"\\s+transform="${escapedTransform}"\\s*/>\\s*</g>\\s*</g>`,
        "g",
      ),
      (_match, maskId, imageId) => {
        maskIds.add(maskId);
        imageIds.add(imageId);
        return "";
      },
    );

    cleaned = cleaned.replace(
      new RegExp(
        `\\n?<g\\s+mask="url\\(#(mask-\\d+)\\)">\\s*<use\\s+xlink:href="#(source-\\d+)"\\s+transform="${escapedTransform}"\\s*/>\\s*</g>`,
        "g",
      ),
      (_match, maskId, imageId) => {
        maskIds.add(maskId);
        imageIds.add(imageId);
        return "";
      },
    );
  }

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

  dark = dark.replace(/<svg\b([^>]*)>/, (match, attrs) => {
    if (/\sfill=/.test(attrs)) return match;
    return `<svg${attrs} fill="none">`;
  });

  if (!/<rect\b[^>]*\bwidth=["']100%["'][^>]*\bheight=["']100%["'][^>]*\bfill=["']black["']/i.test(dark)) {
    dark = dark.replace(
      /(<svg\b[^>]*>)/,
      '$1\n  <rect width="100%" height="100%" fill="black"/>',
    );
  }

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

  await mkdir(outDir, { recursive: true });

  if (inputExt === ".pdf") {
    await convertPdfToSvg(input, lightPath);
  } else if (input !== lightPath) {
    await writeFile(lightPath, await readFile(input, "utf8"));
  }

  let lightSvg = await readFile(lightPath, "utf8");
  if (inputExt === ".pdf") {
    lightSvg = removePdfQrCodes(lightSvg);
  }

  let darkSvg = darkenSvg(lightSvg);

  if (inputExt === ".pdf") {
    lightSvg = removePdfActionPanelVectors(lightSvg);
    darkSvg = removePdfActionPanelVectors(darkSvg);
  }

  await writeFile(lightPath, lightSvg);
  await writeFile(darkPath, darkSvg);

  if (/<image\b/i.test(lightSvg)) {
    console.warn(
      "Warning: the light SVG contains embedded raster <image> nodes. Palette mapping cannot recolor pixels inside those images.",
    );
  }

  console.log(`Light SVG: ${lightPath}`);
  console.log(`Dark SVG:  ${darkPath}`);
  if (inputExt === ".pdf") console.log("PDF converter: pdftocairo");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
