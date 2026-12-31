import type {
  MatrixDataset,
  MatrixScene,
  PreviewEntry,
  PreviewTrack,
  ProjectId,
  ProjectLauncherConfig,
  ReproSpec,
  SpellItem,
} from "./model.ts";
import { DEFAULT_PROJECT, getProjectConfig } from "./siteConfig.ts";

function resolveProjectLauncher(project: ProjectId): ProjectLauncherConfig {
  return (
    getProjectConfig(project) ??
    getProjectConfig(DEFAULT_PROJECT) ?? {
      launcher: project,
      binary: project,
    }
  );
}

export interface ReproSnippet {
  title: string;
  subtitle?: string;
  launcher?: string;
  cli: string;
  toml: string;
}

const VALID_SCENE_PRESETS = new Set(["vanilla", "crisp_hd", "hd2d", "hd2d_plus", "diorama"]);

const TOML_VIDEO_KEYS = new Set([
  "scene_preset",
  "internal_res",
  "shadow_strength",
  "hide_painted_shadows",
  "modern_lighting",
  "modern_shadows",
  "radiance_cascades",
  "soft_shadows",
  "day_night_cycle",
  "base_light",
  "light_intensity",
  "light_reach",
  "color_grade",
  "surface_sheen",
  "depth_fog",
  "bloom",
  "depth_of_field",
  "motion_interpolation",
]);

function formatTomlValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "yes" || trimmed === "true") return "true";
  if (trimmed === "no" || trimmed === "false") return "false";
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return trimmed;
  return JSON.stringify(trimmed);
}

function cliPresetForScenePreset(preset?: string): string {
  switch (preset) {
    case "vanilla":
      return "vanilla";
    case "enhanced":
    case "crisp_hd":
      return "enhanced";
    case "hd2d":
    case "hd2d_plus":
    case "diorama":
    case "control":
    case "modern":
      return "modern-hd";
    default:
      return "modern-hd";
  }
}

function detectWidescreen(text: string): string | null {
  if (/\b32[:x]9\b/i.test(text)) return "32:9";
  if (/\b21[:x]9\b/i.test(text)) return "21:9";
  if (/\b16[:x]10\b/i.test(text)) return "16:10";
  if (/\b16[:x]9\b/i.test(text)) return "16:9";
  if (/\b4[:x]3\b/i.test(text)) return "off";
  return null;
}

function buildTomlBlock(lines: string[], headerComments: string[]): string {
  const comments = headerComments.filter(Boolean).map((c) => `# ${c}`);
  return [...comments, "[video]", ...lines].join("\n");
}

export function buildMatrixRepro(
  dataset: MatrixDataset,
  scene: MatrixScene,
  permId: string | null,
  scale: string,
): ReproSnippet {
  const perm = dataset.permutations.find((p) => p.id === permId);
  const id = perm?.id ?? permId ?? "";
  const label = perm?.label ?? id;

  const launcherCfg = resolveProjectLauncher(dataset.project);
  const comments: string[] = [`${dataset.title}: ${scene.label}`];
  if (scene.subtitle) comments.push(`scene: ${scene.subtitle}`);

  if (launcherCfg.cli) {
    return {
      title: `${scene.label} (${label})`,
      subtitle: dataset.title,
      launcher: launcherCfg.launcher,
      cli: launcherCfg.cli,
      toml: buildTomlBlock([], comments),
    };
  }

  const binary = launcherCfg.binary ?? launcherCfg.launcher;
  const cliParts = [`${binary} --disc "Breath of Fire III (USA).cue"`];
  const tomlLines: string[] = [];

  if (!launcherCfg.useEnhancedPresets) {
    const preset = id || launcherCfg.defaultPreset || "balanced";
    cliParts.push(`--preset ${preset}`, "--renderer vulkan");
    const ws = detectWidescreen(id);
    if (ws) cliParts.push(`--widescreen ${ws}`);
    tomlLines.push(`scene_preset = ${JSON.stringify(preset)}`);
    if (scale !== "1x") comments.push(`preview crop scale: ${scale}`);
  } else if (launcherCfg.includeModsDir) {
    const cliPreset = cliPresetForScenePreset(id);
    cliParts.push(`--preset ${cliPreset}`, "--renderer vulkan", "--internal-res 2");
    if (id !== "vanilla") {
      cliParts.push("--mods-dir ./mods");
      if (launcherCfg.modsNote) comments.push(launcherCfg.modsNote);
    }
    tomlLines.push(
      `scene_preset = ${JSON.stringify(id === "vanilla" ? "vanilla" : "diorama")}`,
      "internal_res = 2",
    );
    if (scale !== "1x") comments.push(`preview crop scale: ${scale}`);
  } else if (dataset.id === "shadows") {
    if (id === "vanilla") {
      cliParts.push("--preset vanilla", "--renderer vulkan");
      tomlLines.push('scene_preset = "vanilla"', "shadow_strength = 0");
    } else {
      const isPainted = id === "painted";
      const strength = isPainted ? 135 : /^\d+$/.test(id) ? Number(id) : 100;
      cliParts.push("--preset modern-hd", "--renderer vulkan", "--internal-res 2");
      tomlLines.push(
        'scene_preset = "diorama"',
        "internal_res = 2",
        `shadow_strength = ${strength}`,
        `hide_painted_shadows = ${isPainted ? "false" : "true"}`,
      );
    }
  } else if (dataset.id === "aspects") {
    const ws = detectWidescreen(id) ?? "auto";
    cliParts.push("--preset modern-hd", `--widescreen ${ws}`, "--fps 120", "--renderer vulkan");
    tomlLines.push('scene_preset = "diorama"', "internal_res = 2", 'motion_interpolation = "smooth"');
    comments.push(`aspect ratio: ${label}`);
  } else if (dataset.id === "presets") {
    const scenePreset = id === "enhanced" ? "crisp_hd" : id === "vanilla" ? "vanilla" : id;
    cliParts.push(`--preset ${cliPresetForScenePreset(id)}`, "--renderer vulkan");
    if (id !== "vanilla") cliParts.push("--internal-res 2");
    tomlLines.push(`scene_preset = ${JSON.stringify(scenePreset || "diorama")}`);
    if (id !== "vanilla") tomlLines.push("internal_res = 2");
  } else {
    cliParts.push(`--preset ${cliPresetForScenePreset(id)}`, "--renderer vulkan");
    if (launcherCfg.includeModsDir && id !== "vanilla") {
      cliParts.push("--mods-dir ./mods");
    }
    tomlLines.push(`scene_preset = ${JSON.stringify(id || "diorama")}`);
  }

  return {
    title: `${scene.label} (${label})`,
    subtitle: dataset.title,
    launcher: launcherCfg.launcher,
    cli: cliParts.join(" "),
    toml: buildTomlBlock(tomlLines, comments),
  };
}

const PREVIEW_AURA_INDEX: Readonly<Record<string, number>> = {
  "aura-paralysis": 0,
  "aura-blind": 1,
  "aura-silence": 2,
  "aura-confusion": 3,
  "aura-sleep": 4,
  "aura-poison": 5,
  "aura-petrified": 6,
  "aura-egg": 7,
  "aura-barrier": 8,
  "aura-focus": 9,
  "aura-examine": 10,
  "aura-learn": 11,
  "aura-offense-up": 12,
  "aura-defense-up": 13,
  "aura-speed-up": 14,
  "aura-mind-up": 15,
  "aura-stat-down": 16,
  "aura-holy-vulnerability": 17,
  "aura-fire-vulnerability": 18,
};

export function buildSpellRepro(spell: SpellItem, project?: ProjectId): ReproSnippet {
  const launcherCfg = resolveProjectLauncher(project ?? spell.project ?? DEFAULT_PROJECT);
  const bmagicMatch = /^bmagic-(\d+)/.exec(spell.id);
  const auraIndex = PREVIEW_AURA_INDEX[spell.id];
  let selectorLine: string;
  if (spell.abilityId !== null) {
    selectorLine = `preview_ability = ${spell.abilityId}`;
  } else if (bmagicMatch) {
    selectorLine = `preview_bmagic = ${Number(bmagicMatch[1])}`;
  } else if (auraIndex !== undefined) {
    selectorLine = `preview_aura = ${auraIndex}`;
  } else {
    selectorLine = `# select spell ${spell.id} in effect.toml`;
  }

  const binary = launcherCfg.binary ?? launcherCfg.launcher;
  const preset = launcherCfg.defaultPreset ?? "modern-hd";
  const cli =
    launcherCfg.spellCli ??
    launcherCfg.cli ??
    `${binary} --disc "Breath of Fire III (USA).cue" --preset ${preset} --renderer vulkan --sim-setup effect.toml`;
  const toml = [
    `# effect.toml: ${spell.name} (${spell.element} / ${spell.family})`,
    spell.vblank !== undefined ? `# vblank: ${spell.vblank}` : "# status aura",
    selectorLine,
    "[video]",
    spell.setting ?? 'spell_particles = "strong"',
    'scene_preset = "diorama"',
  ].join("\n");
  return {
    title: `${spell.name} (${spell.element})`,
    subtitle: spell.family,
    launcher: launcherCfg.launcher,
    cli,
    toml,
  };
}

export function buildTrackRepro(track: PreviewTrack, entry?: PreviewEntry): ReproSnippet {
  const target = entry ?? track.entries[0];
  const launcherCfg = resolveProjectLauncher(track.project);
  const spec: ReproSpec = { ...track.repro, ...target?.repro };
  const comments: string[] = [track.title];

  if (target?.scene) comments.push(`scene: ${target.scene}`);
  if (spec.area !== undefined) comments.push(`area_id=${spec.area}`);
  if (spec.encounter !== undefined) comments.push(`encounter_id=${spec.encounter}`);
  if (spec.origin) comments.push(`origin=(${spec.origin[0]}, ${spec.origin[1]})`);
  if (spec.cameraOffsetY !== undefined) comments.push(`camera_offset_y=${spec.cameraOffsetY}`);

  const resolvedLauncher = spec.launcher ?? launcherCfg.launcher;
  const directCli = spec.cli ?? launcherCfg.cli;
  if (directCli) {
    return {
      title: target ? target.title : track.title,
      subtitle: track.title,
      launcher: resolvedLauncher,
      cli: directCli,
      toml: buildTomlBlock([], comments),
    };
  }

  const binary = spec.launcher ?? launcherCfg.binary ?? launcherCfg.launcher;
  const cliParts = [`${binary} --disc "Breath of Fire III (USA).cue"`];
  const tomlLines: string[] = [];

  const settingsMap = new Map<string, string>();
  if (target) {
    for (const s of target.settings) {
      settingsMap.set(s.key, s.value);
    }
  }

  const rawPreset = (spec.preset ?? target?.preset)?.toLowerCase();
  const scenePreset =
    rawPreset && VALID_SCENE_PRESETS.has(rawPreset)
      ? rawPreset
      : settingsMap.get("scene_preset");

  if (!launcherCfg.useEnhancedPresets) {
    const preset = rawPreset || settingsMap.get("preset")?.toLowerCase() || launcherCfg.defaultPreset || "balanced";
    cliParts.push(`--preset ${preset}`);
  } else {
    cliParts.push(`--preset ${cliPresetForScenePreset(scenePreset ?? rawPreset)}`);
  }

  const ws = detectWidescreen(
    `${target?.title ?? ""} ${target?.scene ?? ""} ${settingsMap.get("aspect") ?? ""} ${track.title}`,
  );
  if (ws) cliParts.push(`--widescreen ${ws}`);

  const internalRes = settingsMap.get("internal_res");
  if (internalRes && /^\d+$/.test(internalRes)) {
    cliParts.push(`--internal-res ${internalRes}`);
  }

  if (settingsMap.get("renderer")?.toLowerCase() === "vulkan" || track.category === "Lighting & Shadows") {
    cliParts.push("--renderer vulkan");
  }

  if (launcherCfg.includeModsDir) {
    cliParts.push("--mods-dir ./mods");
    if (launcherCfg.modsNote) comments.push(launcherCfg.modsNote);
  }

  if (spec.args && spec.args.length > 0) {
    cliParts.push(...spec.args);
  }

  if (!launcherCfg.useEnhancedPresets) {
    const metaKeys = ["area_id", "encounter_id", "ability_id", "stand_x", "stand_y"] as const;
    const metaParts = metaKeys
      .map((k) => (settingsMap.has(k) ? `${k}=${settingsMap.get(k)}` : null))
      .filter((v): v is string => v !== null);
    if (metaParts.length > 0) comments.push(metaParts.join(", "));
  }

  if (scenePreset) {
    tomlLines.push(`scene_preset = ${JSON.stringify(scenePreset)}`);
  }

  for (const [key, value] of settingsMap.entries()) {
    if (key === "scene_preset" || !TOML_VIDEO_KEYS.has(key)) continue;
    tomlLines.push(`${key} = ${formatTomlValue(value)}`);
  }

  if (tomlLines.length === 0) {
    const fallbackPreset = !launcherCfg.useEnhancedPresets
      ? rawPreset || settingsMap.get("preset")?.toLowerCase() || launcherCfg.defaultPreset || "balanced"
      : (scenePreset ?? "diorama");
    tomlLines.push(`scene_preset = ${JSON.stringify(fallbackPreset)}`);
  }

  return {
    title: target ? target.title : track.title,
    subtitle: track.title,
    launcher: resolvedLauncher,
    cli: cliParts.join(" "),
    toml: buildTomlBlock(tomlLines, comments),
  };
}
