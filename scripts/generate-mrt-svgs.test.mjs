import { describe, expect, test } from "bun:test";
import {
  addRouteCasings,
  darkenSvg,
  removeExposedDarkModeArtifacts,
  removeFrameBorderVector,
  removePdfActionPanelVectors,
  removePdfQrCodes,
  replaceColors,
} from "./generate-mrt-svgs.mjs";

describe("dark route rendering", () => {
  test("adds a white casing behind primary route strokes", () => {
    const route =
      '<path fill="none" stroke-width="1.058" stroke-linecap="round" stroke="#0056B8" d="M 0 0 L 20 20"/>';
    const dark = addRouteCasings(`<svg>${route}</svg>`);

    expect(dark).toContain('data-mrt-route-casing="true"');
    expect(dark).toContain('stroke="white"');
    expect(dark).toContain('stroke-width="1.778"');
    expect(dark.indexOf('stroke="white"')).toBeLessThan(dark.indexOf('stroke="#0056B8"'));
  });

  test("does not double an existing casing or outline thin annotation strokes", () => {
    const svg = `<svg>
      <path fill="none" stroke-width="1.8" stroke="white" d="M 0 0 L 20 20"/>
      <path fill="none" stroke-width="1.058" stroke="#0056B8" d="M 0 0 L 20 20"/>
      <path fill="none" stroke-width="0.448" stroke="#00953B" d="M 0 1 L 20 1"/>
    </svg>`;

    expect(addRouteCasings(svg)).not.toContain('data-mrt-route-casing="true"');
  });

  test("removes the exposed Pasir Ris hairline but keeps an intersecting separator", () => {
    const rogue =
      '<path id="rogue" fill="none" stroke-width="0.269" stroke="white" d="M 0.001 0.001 L 0.001 -3.548" transform="matrix(0.998, 0, 0, -0.998, 329.26, 155.12)"/>';
    const separator =
      '<path id="separator" fill="none" stroke-width="0.269" stroke="white" d="M 0.001 0.001 L 0.001 -3.548" transform="matrix(0.998, 0, 0, -0.998, 336.13, 181.57)"/>';
    const cleaned = removeExposedDarkModeArtifacts(`<svg>${rogue}${separator}</svg>`);

    expect(cleaned).not.toContain('id="rogue"');
    expect(cleaned).toContain('id="separator"');
  });
});

describe("dark palette matching", () => {
  test("accepts small color-profile drift", () => {
    const svg = '<path fill="rgb(85.499573%, 91.799927%, 94.499207%)"/>';

    expect(replaceColors(svg)).toContain('fill="#121212"');
  });
});

describe("semantic path matching", () => {
  test("recognizes a full-width header despite coordinate drift", () => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg">
        <path fill="rgb(17.733765%, 16.407776%, 14.964294%)"
          d="M -0.46875 41.136719 L 405.179688 41.136719 L 405.179688 0.0585938 L -0.46875 0.0585938 Z"/>
      </svg>
    `;

    expect(darkenSvg(svg)).toContain('fill="#000"');
  });

  test("removes a full-page stroked frame despite coordinate drift", () => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg">
        <path fill="none" stroke="rgb(13.299561%, 12.199402%, 12.199402%)"
          d="M 405.355913 0.0557164 L 0 0.0557164 L 0 405.411629 L 405.355913 405.411629 Z"/>
      </svg>
    `;

    expect(removeFrameBorderVector(svg)).not.toContain("<path");
  });

  test.each([
    {
      id: "sentosa",
      name: "Sentosa land backdrop",
      fill: "rgb(100%, 100%, 100%)",
      d: "M 140 317 L 202 317 L 202 333 L 140 333 Z",
      expected: "black",
    },
    {
      id: "legend",
      name: "Legend badge",
      fill: "rgb(17.733765%, 16.407776%, 14.964294%)",
      d: "M 21 328 L 46 328 L 46 341 L 21 341 Z",
      expected: "#121212",
    },
    {
      id: "under-construction",
      name: "Under Construction badge",
      fill: "rgb(13.699341%, 12.199402%, 12.5%)",
      d: "M 315 208 L 333 208 L 333 216 L 315 216 Z",
      expected: "black",
    },
  ])("preserves the dark $name across layout revisions", ({ id, fill, d, expected }) => {
    const svg = `<svg><path id="${id}" fill="${fill}" d="${d}"/></svg>`;

    expect(darkenSvg(svg)).toContain(`<path id="${id}" fill="${expected}"`);
  });
});

describe("QR cleanup", () => {
  test("removes QR images by panel location instead of exact transform", () => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
        <image id="source-8" x="0" y="0" width="38" height="41" xlink:href="data:image/png;base64,mask"/>
        <mask id="mask-0">
          <use xlink:href="#source-8" transform="matrix(0.477484, 0, 0, 0.481048, 336.834198, 342.162897)"/>
        </mask>
        <image id="source-7" x="0" y="0" width="38" height="41" xlink:href="data:image/png;base64,qr"/>
        <g clip-path="url(#clip-12)">
          <g mask="url(#mask-0)">
            <use xlink:href="#source-7" transform="matrix(0.477484, 0, 0, 0.481048, 336.834198, 342.162897)"/>
          </g>
        </g>
      </svg>
    `;

    const cleaned = removePdfQrCodes(svg);
    expect(cleaned).not.toContain("source-7");
    expect(cleaned).not.toContain("source-8");
    expect(cleaned).not.toContain("mask-0");
  });

  test("removes reused labels and slightly shifted dividers from the action panel", () => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
        <path id="divider" d="M 331.296875 380.351562 L 330.992188 380.351562 L 330.992188 342.492188 L 331.296875 342.492188 Z"/>
        <use id="download-label" xlink:href="#glyph-23-28" x="340.479389" y="374.506352"/>
        <use id="copyright" xlink:href="#glyph-23-28" x="340.479389" y="392.506352"/>
      </svg>
    `;

    const cleaned = removePdfActionPanelVectors(svg);
    expect(cleaned).not.toContain('id="divider"');
    expect(cleaned).not.toContain('id="download-label"');
    expect(cleaned).toContain('id="copyright"');
  });
});
