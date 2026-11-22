import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
  WORKSPACE_PATHS,
  getWorkspaceDestination,
} from "../lib/workspace-navigation.ts";

test("workspace navigation uses the approved canonical routes", () => {
  assert.deepEqual(WORKSPACE_PATHS, {
    home: "/",
    image: "/image",
    video: "/video",
    assets: "/assets", agent: "/agent",
  });
  for (const [destination, pathname] of Object.entries(WORKSPACE_PATHS)) {
    assert.equal(getWorkspaceDestination(pathname), destination);
  }
  assert.equal(getWorkspaceDestination("/ai-image"), null);
});

test("retired media routes no longer have pages or redirects", () => {
  const config = readFileSync(new URL("../next.config.js", import.meta.url), "utf8");
  assert.equal(existsSync(new URL("../app/ai-image/page.tsx", import.meta.url)), false);
  assert.equal(existsSync(new URL("../app/ai-video/page.tsx", import.meta.url)), false);
  assert.equal(existsSync(new URL("../app/ai-music/page.tsx", import.meta.url)), false);
  assert.doesNotMatch(config, /source: "\/ai-image"/);
  assert.doesNotMatch(config, /source: "\/ai-video"/);
  assert.doesNotMatch(config, /source: "\/ai-music"/);
});

test("workspace sidebar preserves the existing destinations alongside Agent", () => {
  const sidebar = readFileSync(new URL("../components/blocks/workspace-sidebar.tsx", import.meta.url), "utf8");
  for (const label of ["Home", "Image", "Video", "Assets"]) {
    assert.match(sidebar, new RegExp(`label: "${label}"`));
  }
  assert.doesNotMatch(sidebar, /New Create/);
  assert.doesNotMatch(sidebar, /label: "Create"/);
});

test("switching to Agent from a media workspace returns to Home", () => {
  const workspace = readFileSync(new URL("../components/blocks/media-creation-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /if \(isHome && pathname === displayedPath\) setAgentMode\(true\); else router\.push\(publicCampaignHref\("\/\?mode=agent", window\.location\.href\)\);/);
  assert.doesNotMatch(workspace, /if \(isHome\) setAgentMode\(true\); else router\.push\("\/agent"\)/);
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(home, /initialAgentMode=\{params\.mode === "agent"\}/);
});

test("desktop sidebar toggles use lightweight split-panel controls", () => {
  const leftSidebar = readFileSync(new URL("../components/blocks/workspace-sidebar.tsx", import.meta.url), "utf8");
  const workspace = readFileSync(new URL("../components/blocks/media-creation-workspace.tsx", import.meta.url), "utf8");
  assert.match(leftSidebar, /<PanelLeft className="h-4 w-4" strokeWidth=\{1\.5\}/);
  assert.doesNotMatch(leftSidebar, /PanelLeft(?:Open|Close)/);
  assert.match(workspace, /<PanelRight className="h-4 w-4" strokeWidth=\{1\.5\}/);
  assert.doesNotMatch(workspace, /PanelRight(?:Open|Close)/);
  assert.match(workspace, /aria-disabled=\{!detailsRun\}/);
});

test("Agent composer menus layer above conversation media", () => {
  const workspace = readFileSync(new URL("../components/blocks/agent/agent-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /<main data-settings-boundary className="relative z-10/);
  assert.match(workspace, /<div className="relative z-20 shrink-0 px-3 pb-3 sm:px-6 sm:pb-5">/);
});

test("sidebar upgrade is centered and has no trailing arrow", () => {
  const credits = readFileSync(new URL("../components/creation/credits-widget.tsx", import.meta.url), "utf8");
  assert.match(credits, /items-center justify-center/);
  assert.doesNotMatch(credits, /ArrowUpRight/);
});
