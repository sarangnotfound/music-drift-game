"use strict";
/* Worlds. Each world = a base palette + one or more scenery layers.
   Worlds are mixed per song (or by the player in Settings → Worlds) and
   change at the song's own section boundaries. Art direction: layered
   silhouettes with atmospheric perspective, soft light, restrained colour. */

const THEMES = [
  { name: "Dusk",        layer: "dusk",
    sky: ["#0b0a1a", "#2a1640", "#7a3a5c"], haze: "#c76a6a", sunA: "#ffe3a3", sunB: "#ff8a5c", ridge: "#1a1026",
    floor: "#120c1c", line: "#ff9a6b", accent: "#ffcf7a", crystal: "#ff8a5c", crystal2: "#ffe3a3", lyric: "#ffcf7a",
    sun: [0.7, 0.74, 70], stars: 0.35 },
  { name: "Metropolis",  layer: "city",
    sky: ["#04070f", "#0c1a33", "#23406a"], haze: "#3f6c9e", sunA: "#f4f8ff", sunB: "#9cc4ff", ridge: "#08101f",
    floor: "#070d18", line: "#6cc7ff", accent: "#9cdcff", crystal: "#6cc7ff", crystal2: "#ffd68a", lyric: "#bfe4ff",
    sun: [0.8, 0.3, 26], stars: 0.25 },
  { name: "Aurora",      layer: "aurora",
    sky: ["#020a0d", "#06212a", "#11423f"], haze: "#3c7f72", sunA: "#f0fffb", sunB: "#8ff0d0", ridge: "#071a1b",
    floor: "#051315", line: "#6ff0c4", accent: "#b9ff9c", crystal: "#6ff0c4", crystal2: "#eafff7", lyric: "#b9ff9c",
    sun: [0.22, 0.24, 18], stars: 0.9 },
  { name: "Tide",        layer: "ocean",
    sky: ["#030a1a", "#0a2346", "#2b5f8c"], haze: "#5c8fb8", sunA: "#ffffff", sunB: "#b5dcff", ridge: "#0b1d33",
    floor: "#05101f", line: "#7cc8ff", accent: "#b5dcff", crystal: "#7cc8ff", crystal2: "#ffffff", lyric: "#cfe9ff",
    sun: [0.3, 0.4, 34], stars: 0.7 },
  { name: "Signal",      layer: "digital",
    sky: ["#010503", "#04170d", "#0b2e1b"], haze: "#1f5a3a", sunA: "#e6ffef", sunB: "#4dffa0", ridge: "#03120a",
    floor: "#020c06", line: "#4dffa0", accent: "#a6ffcf", crystal: "#4dffa0", crystal2: "#e6ffef", lyric: "#a6ffcf",
    sun: [0.72, 0.32, 22], stars: 0.1 },
  { name: "Blossom",     layer: "sakura",
    sky: ["#170816", "#43153d", "#a24a74"], haze: "#d47a98", sunA: "#fff2f6", sunB: "#ff9fc0", ridge: "#2a0f28",
    floor: "#1a0818", line: "#ff9fc0", accent: "#ffd6e5", crystal: "#ff7fae", crystal2: "#fff2f6", lyric: "#ffd6e5",
    sun: [0.62, 0.52, 58], stars: 0.25 },
  { name: "Tempest",     layer: "storm",
    sky: ["#05060a", "#141a28", "#2c3549"], haze: "#4a5670", sunA: "#ffffff", sunB: "#a9b8ff", ridge: "#0c1019",
    floor: "#080b12", line: "#a9b8ff", accent: "#e3e9ff", crystal: "#a9b8ff", crystal2: "#ffffff", lyric: "#e3e9ff",
    sun: [0.8, 0.3, 0], stars: 0 },
  { name: "Orbit",       layer: "cosmos",
    sky: ["#010004", "#0c0420", "#26103d"], haze: "#4b2a6b", sunA: "#ffc98a", sunB: "#ff6f8e", ridge: "#0d0618",
    floor: "#08040f", line: "#ffb36b", accent: "#ffd27a", crystal: "#ff7fbf", crystal2: "#ffd27a", lyric: "#ffc4e4",
    sun: [0.72, 0.42, 48], stars: 1 },
  { name: "Mirage",      layer: "mirage",
    sky: ["#120a1a", "#4a2338", "#c8785a"], haze: "#e3a476", sunA: "#fff4d6", sunB: "#ffb36b", ridge: "#3a1c26",
    floor: "#1c0e14", line: "#ffb36b", accent: "#ffd9a0", crystal: "#ff9a5c", crystal2: "#fff4d6", lyric: "#ffd9a0",
    sun: [0.35, 0.6, 80], stars: 0.2 },
  { name: "Canopy",      layer: "canopy",
    sky: ["#020a07", "#08241a", "#1a4a32"], haze: "#3f7a52", sunA: "#f4ffe0", sunB: "#c8ff7a", ridge: "#04140c",
    floor: "#030d08", line: "#c8ff7a", accent: "#e6ff9c", crystal: "#8cff7a", crystal2: "#f4ffe0", lyric: "#e6ff9c",
    sun: [0.78, 0.26, 18], stars: 0.3 },
  { name: "Nightdrive",  layer: "drive",
    sky: ["#03030c", "#12123a", "#3a2a6a"], haze: "#6a4a8a", sunA: "#ffe6c2", sunB: "#ff9a3d", ridge: "#0a0a1e",
    floor: "#06061a", line: "#ff9a3d", accent: "#ffcf8a", crystal: "#ff6a8a", crystal2: "#ffcf8a", lyric: "#ffcf8a",
    sun: [0.2, 0.28, 16], stars: 0.5 },
  { name: "Abyss",       layer: "abyss",
    sky: ["#00060c", "#032036", "#0a4a66"], haze: "#1a6a86", sunA: "#e0fbff", sunB: "#5fe0ff", ridge: "#021420",
    floor: "#020c14", line: "#5fe0ff", accent: "#a0f4ff", crystal: "#5fe0ff", crystal2: "#e0fbff", lyric: "#a0f4ff",
    sun: [0.5, 0.05, 0], stars: 0 },
  { name: "Sky Isles",   layer: "isles",
    sky: ["#0d1636", "#3a5a9a", "#e0a088"], haze: "#f0c0a0", sunA: "#fffaf0", sunB: "#ffc89a", ridge: "#2a3058",
    floor: "#141a36", line: "#ffd6b0", accent: "#fff0d8", crystal: "#9ab8ff", crystal2: "#fff0d8", lyric: "#fff0d8",
    sun: [0.66, 0.68, 56], stars: 0.15 },
  { name: "Caldera", layer: "volcano",
    sky: ["#0a0405", "#2a0a08", "#6a1a0c"], haze: "#a0381a", sunA: "#ffd08a", sunB: "#ff5a1f", ridge: "#1a0806",
    floor: "#120505", line: "#ff6a2a", accent: "#ffb36b", crystal: "#ff5a1f", crystal2: "#ffd08a", lyric: "#ffc98a",
    sun: [0.2, 0.25, 0], stars: 0.1 },
  { name: "Glacier", layer: "glacier",
    sky: ["#020812", "#0c2338", "#3a6a8a"], haze: "#8ab8d0", sunA: "#ffffff", sunB: "#bfe8ff", ridge: "#16324a",
    floor: "#0a1a2a", line: "#bfe8ff", accent: "#e8f8ff", crystal: "#8fd8ff", crystal2: "#ffffff", lyric: "#dff4ff",
    sun: [0.7, 0.3, 22], stars: 0.6 },
  { name: "Savanna", layer: "savanna",
    sky: ["#1a0a0a", "#6a2a14", "#e08a3a"], haze: "#f0a860", sunA: "#fff2c0", sunB: "#ffb040", ridge: "#3a1a0e",
    floor: "#1e0e08", line: "#ffb040", accent: "#ffe0a0", crystal: "#ff9a3a", crystal2: "#fff2c0", lyric: "#ffe0a0",
    sun: [0.55, 0.64, 105], stars: 0.1 },
  { name: "Bamboo", layer: "bamboo",
    sky: ["#04100a", "#123a24", "#4a7a4a"], haze: "#9ac08a", sunA: "#f4ffe8", sunB: "#c8f0a0", ridge: "#0a1e10",
    floor: "#08140c", line: "#c8f0a0", accent: "#e8ffd0", crystal: "#8ad87a", crystal2: "#f4ffe8", lyric: "#e8ffd0",
    sun: [0.3, 0.3, 26], stars: 0.1 },
  { name: "Bazaar", layer: "bazaar",
    sky: ["#05020c", "#1a0830", "#3a1048"], haze: "#6a2a6a", sunA: "#ffe0f0", sunB: "#ff4fa0", ridge: "#0e0614",
    floor: "#0a0410", line: "#ff4fa0", accent: "#4ff0ff", crystal: "#ff4fa0", crystal2: "#4ff0ff", lyric: "#ffd0ef",
    sun: [0.5, 0.1, 0], stars: 0.05 },
  { name: "Ruins", layer: "ruins",
    sky: ["#0c0a14", "#2e2440", "#8a6a7a"], haze: "#b8909a", sunA: "#fff0e0", sunB: "#ffc0a0", ridge: "#241c2c",
    floor: "#16121c", line: "#ffc0a0", accent: "#ffe8d0", crystal: "#d8a0b0", crystal2: "#fff0e0", lyric: "#ffe8d0",
    sun: [0.75, 0.5, 58], stars: 0.3 },
  { name: "Turbines", layer: "turbines",
    sky: ["#08101c", "#2a4a6a", "#a0b8c8"], haze: "#c8d8e0", sunA: "#ffffff", sunB: "#ffe0b0", ridge: "#2a3a4a",
    floor: "#141c26", line: "#ffe0b0", accent: "#ffffff", crystal: "#9ac8ff", crystal2: "#ffffff", lyric: "#ffffff",
    sun: [0.2, 0.55, 38], stars: 0.1 },
  { name: "Beacon", layer: "beacon",
    sky: ["#02040a", "#0a1830", "#24406a"], haze: "#4a6a90", sunA: "#fffbe8", sunB: "#ffe9a0", ridge: "#0a1424",
    floor: "#060c18", line: "#ffe9a0", accent: "#fff3c0", crystal: "#8ab8ff", crystal2: "#fff3c0", lyric: "#fff3c0",
    sun: [0.82, 0.22, 12], stars: 0.8 },
  { name: "Fungal", layer: "fungal",
    sky: ["#05020a", "#1a0a2a", "#3a1a4a"], haze: "#6a3a7a", sunA: "#e0d0ff", sunB: "#b080ff", ridge: "#120818",
    floor: "#0c0612", line: "#c08aff", accent: "#7affd8", crystal: "#b080ff", crystal2: "#7affd8", lyric: "#d8c8ff",
    sun: [0.5, 0.1, 0], stars: 0.3 },
  { name: "Caverns", layer: "caverns",
    sky: ["#020204", "#0a0a14", "#1a1830"], haze: "#2a2a4a", sunA: "#e0f0ff", sunB: "#7ab0ff", ridge: "#08080e",
    floor: "#06060a", line: "#9ad0ff", accent: "#c0e8ff", crystal: "#7ab0ff", crystal2: "#e0f0ff", lyric: "#c0e8ff",
    sun: [0.5, 0.1, 0], stars: 0 },
  { name: "Festival", layer: "festival",
    sky: ["#02020a", "#0a0a24", "#1a1a3a"], haze: "#3a3a6a", sunA: "#ffffff", sunB: "#ffd080", ridge: "#0a0a18",
    floor: "#06060e", line: "#ffd080", accent: "#ff8ad8", crystal: "#8ad0ff", crystal2: "#ffd080", lyric: "#ffe8c0",
    sun: [0.85, 0.2, 12], stars: 0.5 },
  { name: "Karst", layer: "karst",
    sky: ["#0a0e10", "#2a3a3a", "#9ab0a0"], haze: "#c0d0c0", sunA: "#fffbe8", sunB: "#ffd8a0", ridge: "#2a3a34",
    floor: "#121a18", line: "#ffd8a0", accent: "#fff0d0", crystal: "#8ac8a8", crystal2: "#fff0d0", lyric: "#fff0d0",
    sun: [0.3, 0.4, 38], stars: 0.1 },
  { name: "Night Train", layer: "train",
    sky: ["#03030a", "#101030", "#2a2050"], haze: "#4a3a70", sunA: "#fff4d8", sunB: "#ffcf70", ridge: "#0a0a1a",
    floor: "#06060e", line: "#ffcf70", accent: "#ffe0a0", crystal: "#8ab0ff", crystal2: "#ffe0a0", lyric: "#ffe0a0",
    sun: [0.72, 0.25, 28], stars: 0.7 },
  { name: "Orbital", layer: "orbital",
    sky: ["#000004", "#02030c", "#060a1a"], haze: "#1a2a4a", sunA: "#ffffff", sunB: "#8ac8ff", ridge: "#04060c",
    floor: "#03040a", line: "#8ac8ff", accent: "#c8e8ff", crystal: "#8ac8ff", crystal2: "#ffffff", lyric: "#c8e8ff",
    sun: [0.86, 0.14, 9], stars: 1 },
  { name: "Event Horizon", layer: "blackhole",
    sky: ["#000000", "#05020a", "#120818"], haze: "#2a1030", sunA: "#fff0d0", sunB: "#ff9a40", ridge: "#05030a",
    floor: "#030206", line: "#ff9a40", accent: "#ffd090", crystal: "#ff7a50", crystal2: "#ffd090", lyric: "#ffd8a8",
    sun: [0.5, 0.1, 0], stars: 1 },
  { name: "Taiga", layer: "taiga",
    sky: ["#040a10", "#122434", "#3a5a6a"], haze: "#7a98a8", sunA: "#ffffff", sunB: "#d8eaff", ridge: "#0c1a20",
    floor: "#081016", line: "#d8eaff", accent: "#ffffff", crystal: "#9ad0e8", crystal2: "#ffffff", lyric: "#eaf6ff",
    sun: [0.25, 0.3, 20], stars: 0.5 },
  { name: "Falls", layer: "falls",
    sky: ["#04100e", "#123a34", "#5a8a7a"], haze: "#9ac0b0", sunA: "#f8fff8", sunB: "#d0ffe8", ridge: "#0e2420",
    floor: "#08140f", line: "#d0ffe8", accent: "#f0fff8", crystal: "#7ad8b8", crystal2: "#f8fff8", lyric: "#f0fff8",
    sun: [0.7, 0.24, 22], stars: 0.1 },
  { name: "Autumn", layer: "autumn",
    sky: ["#120806", "#3a1a10", "#c06a3a"], haze: "#e09a6a", sunA: "#fff0d8", sunB: "#ffb070", ridge: "#2a140c",
    floor: "#180c08", line: "#ffb070", accent: "#ffd0a0", crystal: "#ff7a3a", crystal2: "#ffd0a0", lyric: "#ffd8b0",
    sun: [0.65, 0.56, 66], stars: 0.1 },
  { name: "Tropics", layer: "tropics",
    sky: ["#0a0618", "#3a1a4a", "#f08a6a"], haze: "#ffb08a", sunA: "#fff4d0", sunB: "#ff8a6a", ridge: "#1a0c20",
    floor: "#100814", line: "#ff8a6a", accent: "#ffe0b0", crystal: "#ff6a8a", crystal2: "#ffe0b0", lyric: "#ffe0c8",
    sun: [0.6, 0.7, 88], stars: 0.2 },
  { name: "Lunar", layer: "lunar",
    sky: ["#000000", "#020206", "#0a0a14"], haze: "#3a3a44", sunA: "#ffffff", sunB: "#9ab8ff", ridge: "#2a2a30",
    floor: "#141418", line: "#c8d8ff", accent: "#ffffff", crystal: "#9ab8ff", crystal2: "#ffffff", lyric: "#e8eeff",
    sun: [0.85, 0.14, 8], stars: 1 },
  { name: "Foundry", layer: "foundry",
    sky: ["#0a0806", "#2a1c14", "#6a4a30"], haze: "#8a6a4a", sunA: "#ffe8c0", sunB: "#ff8a3a", ridge: "#1a120c",
    floor: "#100a06", line: "#ff8a3a", accent: "#ffc080", crystal: "#ff8a3a", crystal2: "#ffe8c0", lyric: "#ffd8a8",
    sun: [0.3, 0.4, 34], stars: 0 },
  { name: "Circuit", layer: "circuit",
    sky: ["#010406", "#031018", "#06202a"], haze: "#0e3a44", sunA: "#e0ffff", sunB: "#3affe0", ridge: "#02121a",
    floor: "#020c10", line: "#3affe0", accent: "#a0fff0", crystal: "#3affe0", crystal2: "#e0ffff", lyric: "#a0fff0",
    sun: [0.5, 0.1, 0], stars: 0 },
  { name: "Temple", layer: "temple",
    sky: ["#05100a", "#163a26", "#5a8a5a"], haze: "#8ab890", sunA: "#fff8e0", sunB: "#ffd080", ridge: "#0a1c10",
    floor: "#08120a", line: "#ffd080", accent: "#ffe8b0", crystal: "#8ad890", crystal2: "#fff8e0", lyric: "#ffe8b0",
    sun: [0.75, 0.35, 30], stars: 0.1 },
  { name: "Harbor", layer: "harbor",
    sky: ["#060a14", "#1a2a44", "#5a6a8a"], haze: "#8a98b0", sunA: "#fff0e0", sunB: "#ffb080", ridge: "#101828",
    floor: "#0a101c", line: "#ffb080", accent: "#ffd0a0", crystal: "#80c0ff", crystal2: "#ffd0a0", lyric: "#ffe0c8",
    sun: [0.2, 0.55, 44], stars: 0.3 },
  { name: "Rooftops", layer: "rooftops",
    sky: ["#04040c", "#141a38", "#3a3a6a"], haze: "#5a5a8a", sunA: "#ffffff", sunB: "#c0c8ff", ridge: "#0a0a18",
    floor: "#08081a", line: "#ff9ac0", accent: "#ffd0e0", crystal: "#ff9ac0", crystal2: "#c0c8ff", lyric: "#ffd0e0",
    sun: [0.78, 0.25, 24], stars: 0.6 },
  { name: "Hamlet", layer: "hamlet",
    sky: ["#040812", "#14223a", "#3a4a6a"], haze: "#8a9ab8", sunA: "#ffffff", sunB: "#dde8ff", ridge: "#0e1626",
    floor: "#0a101c", line: "#ffcf80", accent: "#ffe0a8", crystal: "#9ac8ff", crystal2: "#ffe0a8", lyric: "#fff0d8",
    sun: [0.3, 0.25, 22], stars: 0.7 },
  { name: "Polder", layer: "polder",
    sky: ["#0a1430", "#4a6aa0", "#f0b890"], haze: "#f0c8a8", sunA: "#fff8e8", sunB: "#ffc090", ridge: "#2a3448",
    floor: "#141a28", line: "#ffd0a0", accent: "#ffffff", crystal: "#ff7a9a", crystal2: "#fff0d0", lyric: "#ffffff",
    sun: [0.6, 0.66, 52], stars: 0.1 },
  { name: "Balloons", layer: "balloons",
    sky: ["#0a1a3a", "#3a6ab0", "#f8c0a0"], haze: "#ffd8c0", sunA: "#fffaf0", sunB: "#ffd0a0", ridge: "#2a3a5a",
    floor: "#141c30", line: "#ffd0a0", accent: "#ffffff", crystal: "#ff8a7a", crystal2: "#fff0c0", lyric: "#ffffff",
    sun: [0.3, 0.6, 50], stars: 0 },
  { name: "Canyon", layer: "canyon",
    sky: ["#140806", "#4a1e10", "#d0703a"], haze: "#e89a60", sunA: "#fff0c8", sunB: "#ffa050", ridge: "#3a160c",
    floor: "#1c0a06", line: "#ffa050", accent: "#ffd8a0", crystal: "#ff7a40", crystal2: "#ffe0b0", lyric: "#ffe0b8",
    sun: [0.4, 0.5, 58], stars: 0.1 },
  { name: "Bayou", layer: "bayou",
    sky: ["#040a08", "#14281e", "#3a5a44"], haze: "#6a8a6a", sunA: "#f0ffe0", sunB: "#c8e8a0", ridge: "#0a140c",
    floor: "#060c08", line: "#c8e8a0", accent: "#f0ff9a", crystal: "#9ae08a", crystal2: "#f0ff9a", lyric: "#e8ffc0",
    sun: [0.7, 0.3, 26], stars: 0.4 },
  { name: "Lagoon", layer: "lagoon",
    sky: ["#04182a", "#0a4a6a", "#2aa0b0"], haze: "#7ad8d0", sunA: "#ffffff", sunB: "#c8fff4", ridge: "#063040",
    floor: "#042030", line: "#7affe8", accent: "#c8fff4", crystal: "#ffb07a", crystal2: "#ffffff", lyric: "#e8fffa",
    sun: [0.5, 0.05, 0], stars: 0 },
  { name: "Asteroids", layer: "asteroids",
    sky: ["#000002", "#06040e", "#140c22"], haze: "#2a2040", sunA: "#fff0e0", sunB: "#ffb080", ridge: "#0a0810",
    floor: "#05040a", line: "#ffb080", accent: "#ffd8b0", crystal: "#c0a0ff", crystal2: "#ffd8b0", lyric: "#ffe0c8",
    sun: [0.8, 0.2, 16], stars: 1 },
  { name: "Red Planet", layer: "redplanet",
    sky: ["#140604", "#3a1208", "#a0401a"], haze: "#c86a3a", sunA: "#fff0e0", sunB: "#a0c8ff", ridge: "#2a0c06",
    floor: "#160604", line: "#ff9a5a", accent: "#ffd0a0", crystal: "#ff7a4a", crystal2: "#a0c8ff", lyric: "#ffd8b8",
    sun: [0.3, 0.3, 14], stars: 0.4 },
  { name: "Rings", layer: "rings",
    sky: ["#02020a", "#0a0a24", "#22184a"], haze: "#4a3a7a", sunA: "#ffe8c8", sunB: "#ffb88a", ridge: "#0c0a1c",
    floor: "#080612", line: "#ffc8a0", accent: "#ffe0c8", crystal: "#a8a0ff", crystal2: "#ffe0c8", lyric: "#ffe8d8",
    sun: [0.5, 0.1, 0], stars: 0.9 },
  { name: "Cathedral", layer: "cathedral",
    sky: ["#06040c", "#1e1430", "#4a3050"], haze: "#7a5a7a", sunA: "#fff0d8", sunB: "#ffc880", ridge: "#120c1a",
    floor: "#0c0812", line: "#ffc880", accent: "#ffe0b0", crystal: "#d0a0ff", crystal2: "#ffe0b0", lyric: "#ffe8c8",
    sun: [0.2, 0.25, 20], stars: 0.5 },
  { name: "Lanterns", layer: "lanterns",
    sky: ["#05040e", "#1c1238", "#4a2a50"], haze: "#7a4a6a", sunA: "#fff0c8", sunB: "#ffa850", ridge: "#120a1c",
    floor: "#0a0612", line: "#ffa850", accent: "#ffd890", crystal: "#ff8a5a", crystal2: "#ffd890", lyric: "#ffe0b0",
    sun: [0.75, 0.2, 14], stars: 0.6 },
  { name: "Twister", layer: "twister",
    sky: ["#0a0c0a", "#2a3020", "#6a6a44"], haze: "#9a9a70", sunA: "#f8f0d0", sunB: "#d8d0a0", ridge: "#1a1c12",
    floor: "#10120a", line: "#e8e0a8", accent: "#fff8d0", crystal: "#c8d08a", crystal2: "#fff8d0", lyric: "#fff8e0",
    sun: [0.5, 0.1, 0], stars: 0 },
  { name: "Meadow", layer: "meadow",
    sky: ["#1a3a80", "#4a80c8", "#a8d8f0"], haze: "#d8f0f8", sunA: "#fffff0", sunB: "#fff0a0", ridge: "#3a6a3a",
    floor: "#1a2e1a", line: "#fff0a0", accent: "#ffffff", crystal: "#ff8ab0", crystal2: "#fff0a0", lyric: "#ffffff",
    sun: [0.78, 0.25, 40], stars: 0 },
  { name: "Summit", layer: "summit",
    sky: ["#0a1030", "#3a4a8a", "#f0b8a0"], haze: "#f8d0c0", sunA: "#fffaf0", sunB: "#ffc8a0", ridge: "#2a3058",
    floor: "#141830", line: "#ffd8b8", accent: "#ffffff", crystal: "#a8c8ff", crystal2: "#ffffff", lyric: "#ffffff",
    sun: [0.3, 0.72, 46], stars: 0.2 },
  { name: "Clockwork", layer: "clockwork",
    sky: ["#0a0806", "#2a2014", "#5a4228"], haze: "#8a6a44", sunA: "#fff0d0", sunB: "#e8b060", ridge: "#1a140c",
    floor: "#100c08", line: "#e8b060", accent: "#ffd890", crystal: "#d0a060", crystal2: "#ffe8b0", lyric: "#ffe8c0",
    sun: [0.5, 0.1, 0], stars: 0 },
  { name: "Haunted", layer: "haunted",
    sky: ["#040408", "#10101e", "#2a2a3a"], haze: "#4a4a5a", sunA: "#f0f8ff", sunB: "#c8d8ff", ridge: "#08080e",
    floor: "#06060a", line: "#b8a0ff", accent: "#d8c8ff", crystal: "#8aff9a", crystal2: "#d8c8ff", lyric: "#e8e0ff",
    sun: [0.72, 0.28, 34], stars: 0.5 },
  { name: "Bridge", layer: "bridge",
    sky: ["#0a0a18", "#2a2a4a", "#8a6a7a"], haze: "#b09098", sunA: "#fff0e0", sunB: "#ffb090", ridge: "#1a1424",
    floor: "#0e0a16", line: "#ff8a5a", accent: "#ffc8a0", crystal: "#ff6a4a", crystal2: "#ffc8a0", lyric: "#ffe0d0",
    sun: [0.75, 0.55, 46], stars: 0.2 },
  { name: "Arena", layer: "arena",
    sky: ["#030208", "#0c0a1c", "#1a1430"], haze: "#3a2a5a", sunA: "#ffffff", sunB: "#a0c8ff", ridge: "#06040c",
    floor: "#05030a", line: "#ff4fa0", accent: "#4ff0ff", crystal: "#ff4fa0", crystal2: "#4ff0ff", lyric: "#ffffff",
    sun: [0.5, 0.1, 0], stars: 0.1 },
  { name: "Disco", layer: "disco",
    sky: ["#08020c", "#200830", "#3a1048"], haze: "#5a2a6a", sunA: "#ffffff", sunB: "#ffd0ff", ridge: "#0e0414",
    floor: "#0a0410", line: "#ffd040", accent: "#40f0ff", crystal: "#ff50c0", crystal2: "#ffd040", lyric: "#ffffff",
    sun: [0.5, 0.1, 0], stars: 0.2 },
  { name: "Spectrum", layer: "spectrum",
    sky: ["#020208", "#0a0a20", "#16163a"], haze: "#2a2a5a", sunA: "#ffffff", sunB: "#9ae0ff", ridge: "#06061a",
    floor: "#040412", line: "#9ae0ff", accent: "#ff9ae0", crystal: "#9ae0ff", crystal2: "#ff9ae0", lyric: "#ffffff",
    sun: [0.5, 0.1, 0], stars: 0.4 },
  { name: "Turntable", layer: "turntable",
    sky: ["#080608", "#1e1418", "#4a2a30"], haze: "#7a4a50", sunA: "#ffe8d8", sunB: "#ff9a7a", ridge: "#140c10",
    floor: "#0c080a", line: "#ff9a7a", accent: "#ffd0c0", crystal: "#ff7a6a", crystal2: "#ffd0c0", lyric: "#ffe0d8",
    sun: [0.5, 0.1, 0], stars: 0.2 },
  { name: "Origami", layer: "origami",
    sky: ["#1a1420", "#5a4060", "#e8b0a8"], haze: "#f0c8c0", sunA: "#fff8f0", sunB: "#ffc0b0", ridge: "#3a2a40",
    floor: "#1c1420", line: "#ffc0b0", accent: "#ffffff", crystal: "#ff8aa0", crystal2: "#fff0e8", lyric: "#ffffff",
    sun: [0.65, 0.5, 50], stars: 0.1 },
  { name: "Ember",       layer: "inferno",
    sky: ["#0f0303", "#3a0b07", "#8a2b0e"], haze: "#c2541f", sunA: "#fff0b3", sunB: "#ff5a1f", ridge: "#1c0605",
    floor: "#120404", line: "#ff8a3d", accent: "#ffd27a", crystal: "#ff6a2a", crystal2: "#ffd27a", lyric: "#ffe2a6",
    sun: [0.5, 0.8, 110], stars: 0.15 },
];
const LAYERS = THEMES.map(t => t.layer);
const COLOR_KEYS = ["haze", "sunA", "sunB", "ridge", "floor", "line", "accent", "crystal", "crystal2", "lyric"];
for(const th of THEMES){
  for(const k of COLOR_KEYS) th[k] = hexRgb(th[k]);
  th.sky = th.sky.map(hexRgb);
  th.wts = { [th.layer]: 1 };
}

/* ---------------- world mixing ---------------- */
const WorldOpts = {
  // we persist the *disabled* worlds so newly added sceneries are on by default
  enabled: (() => { const off = store.get("worldsOff", []); const en = LAYERS.filter(l => !off.includes(l)); return en.length ? en : LAYERS.slice(); })(),
  mix: store.get("mixMode", "blend"),             // pure | blend | wild
  loveOnly: false,                                // set from storage by scenery5.js
  save(){ store.set("worldsOff", LAYERS.filter(l => !this.enabled.includes(l))); store.set("mixMode", this.mix); store.set("loveOnly", !!this.loveOnly); worldCache.clear(); refreshMenuWorlds(); }
};

function rng(seed){ let s = (seed >>> 0) || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function shuffle(arr, r){ for(let i = arr.length - 1; i > 0; i--){ const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

/** n worlds: Dusk opens and Ember closes when enabled; drop sections get an extra layer. */
function makeWorlds(n, seed, dropFlags = [], only = null){
  let pool = THEMES.map((_, i) => i).filter(i => WorldOpts.enabled.includes(THEMES[i].layer));
  if(only === "city"){   // GTA songs play only the city worlds (scenery6.js)
    const city = THEMES.map((_, i) => i).filter(i => THEMES[i].gta);
    pool = pool.filter(i => THEMES[i].gta); if(!pool.length) pool = city;
  } else pool = pool.filter(i => !THEMES[i].gta);   // ...and other songs never get them
  if(only !== "city" && WorldOpts.loveOnly){   // Settings → Worlds → "Love worlds only" (scenery5.js)
    const love = THEMES.map((_, i) => i).filter(i => THEMES[i].love);
    pool = pool.filter(i => THEMES[i].love); if(!pool.length) pool = love;
  }
  if(!pool.length) pool = THEMES.map((_, i) => i);
  const r = rng(seed), last = THEMES.length - 1;
  const first = pool.includes(0) ? 0 : null, fin = pool.includes(last) && n > 1 ? last : null;
  const mid = shuffle(pool.filter(i => i !== first && i !== fin), r);
  const worlds = []; let mi = 0;
  for(let k = 0; k < n; k++){
    let p;
    if(k === 0 && first !== null) p = first;
    else if(k === n - 1 && fin !== null) p = fin;
    else p = mid.length ? mid[mi++ % mid.length] : pool[k % pool.length];
    if(worlds.length && worlds[worlds.length - 1].p === p && pool.length > 1) p = pool[(pool.indexOf(p) + 1) % pool.length];
    let count = WorldOpts.mix === "pure" ? 0 : WorldOpts.mix === "wild" ? 2 : (r() < 0.7 ? 1 : 0);
    if(dropFlags[k] && WorldOpts.mix !== "pure") count++;
    const cand = shuffle(pool.filter(i => i !== p && THEMES[i].layer !== "dusk"), r);
    worlds.push({ p, extras: cand.slice(0, Math.min(count, 3)) });
  }
  return worlds;
}

const worldCache = new Map();
function worldTheme(w){
  const key = w.p + ":" + w.extras.join(",");
  if(worldCache.has(key)) return worldCache.get(key);
  const base = THEMES[w.p], th = { ...base, wts: { [base.layer]: 1 } };
  if(w.extras.length){
    const e = THEMES[w.extras[0]];
    for(const k of COLOR_KEYS) th[k] = mixRgb(base[k], e[k], 0.22);
    th.sky = base.sky.map((c, i) => mixRgb(c, e.sky[i], 0.18));
    th.stars = Math.max(base.stars, e.stars * 0.6);
  }
  for(const x of w.extras) th.wts[THEMES[x].layer] = (th.wts[THEMES[x].layer] || 0) + 0.85;
  th.name = base.name + w.extras.map(x => " · " + THEMES[x].name).join("");
  worldCache.set(key, th);
  return th;
}

function blendTheme(a, b, f){
  const p = { w: {} };
  for(const l of LAYERS) p.w[l] = (a.wts[l] || 0) * (1 - f) + (b.wts[l] || 0) * f;
  for(const k of COLOR_KEYS) p[k] = mixRgb(a[k], b[k], f);
  p.sky = a.sky.map((c, i) => mixRgb(c, b.sky[i], f));
  p.sun = a.sun.map((v, i) => lerp(v, b.sun[i], f));
  p.stars = lerp(a.stars, b.stars, f);
  p.name = f < 0.5 ? a.name : b.name;
  return p;
}

/** World changes land on the song's own section boundaries (drops first). */
function themeSchedule(an, seedText = "", only = null){
  const dur = an.duration, n = Math.max(1, Math.min(12, 1 + Math.floor(dur / 24)));
  const stops = [];
  const chorus = an.repeats ? an.repeats.starts : [];
  const cands = (an.hyper || []).map(h => h[0]).concat(chorus, an.sections.filter(s => s.d > 0).map(s => s.t));
  const all = an.sections.map(s => s.t);
  for(let k = 1; k < n; k++){
    const target = dur * k / n, minT = (stops[stops.length - 1] || 0) + 12;
    let best = null, bd = dur * 0.09;
    for(const list of [cands, all]){
      for(const t of list){ if(t < minT) continue; const d = Math.abs(t - target); if(d < bd){ bd = d; best = t; } }
      if(best !== null) break;
    }
    let st = best !== null ? best : Math.max(target, minT);
    let onDrop = false;
    for(const h of an.hyper || []) if(Math.abs(h[0] - st) < 5 && h[0] >= minT){ st = h[0]; onDrop = true; break; }
    if(!onDrop && typeof snapDownbeat === "function") st = snapDownbeat(an, st, 0.8);
    stops.push(st);
  }
  let seed = 7; for(const ch of seedText + Math.round(dur) + WorldOpts.mix + (WorldOpts.loveOnly ? "love" : "") + (only || "") + WorldOpts.enabled.join()) seed = (seed * 31 + ch.charCodeAt(0)) % 1000003;
  const dropFlags = [false].concat(stops.map(s => (an.hyper || []).some(h => s >= h[0] - 0.5 && s < h[1])));
  return { stops, worlds: makeWorlds(n, seed, dropFlags, only), TR: 2.4 };
}
const worldName = w => worldTheme(w).name;

function themeAt(sched, t){
  const { stops, worlds, TR } = sched;
  let k = -1; while(k + 1 < stops.length && t >= stops[k + 1]) k++;
  if(k < 0){ const a = worldTheme(worlds[0]); return blendTheme(a, a, 0); }
  const f = clamp((t - stops[k]) / TR, 0, 1);
  return blendTheme(worldTheme(worlds[k]), worldTheme(worlds[k + 1]), smooth(f));
}

let MENU_WORLDS = [], MENU_ONLY = null;   // MENU_ONLY = "city" while a GTA song is loaded
function refreshMenuWorlds(){ MENU_WORLDS = makeWorlds(10, 4242 + WorldOpts.enabled.length * 7 + WorldOpts.mix.length + (WorldOpts.loveOnly ? 13 : 0), [], MENU_ONLY); }
refreshMenuWorlds();
function menuTheme(sec){
  const n = MENU_WORLDS.length, x = mod(sec / 10, n), i = Math.floor(x), f = smooth(clamp((x - i - 0.75) / 0.25, 0, 1));
  return blendTheme(worldTheme(MENU_WORLDS[i]), worldTheme(MENU_WORLDS[(i + 1) % n]), f);
}

/* ---------------- drawing ---------------- */
const STARS = Array.from({ length: 160 }, (_, i) => ({ x: hash(i), y: hash(i + 500) * 0.7, r: hash(i + 900) * 1.3 + 0.4, p: hash(i + 1300) * 6 }));

// smooth layered ridge noise
function ridgeY(x, seed, amp){
  return Math.sin(x * 0.0021 + seed) * amp * 0.55 + Math.sin(x * 0.0057 + seed * 2.3) * amp * 0.3 + Math.sin(x * 0.0149 + seed * 0.7) * amp * 0.15;
}

/** Everything behind the track. v = {t, sec, pal, pulse, inten, bass, world, gy, beatIdx, hyper} */
function drawBackdrop(g, v){
  const { pal, gy, world, sec } = v, w = pal.w;

  // sky with a hazy horizon band
  const sky = g.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, css(pal.sky[0])); sky.addColorStop(0.55, css(pal.sky[1])); sky.addColorStop(0.92, css(pal.sky[2])); sky.addColorStop(1, css(pal.haze));
  g.fillStyle = sky; g.fillRect(-60, -60, W + 120, gy + 60);
  const vibe = v.vibe || 0;   // beat vibe (game.js beatVibe): the world moves with the music
  if(vibe > 0.02){
    const bl = g.createLinearGradient(0, gy * 0.35, 0, gy);
    bl.addColorStop(0, css(pal.sunB, 0)); bl.addColorStop(1, css(pal.sunB, 0.09 * vibe));
    g.globalCompositeOperation = "lighter"; g.fillStyle = bl; g.fillRect(-60, gy * 0.35, W + 120, gy * 0.65 + 2); g.globalCompositeOperation = "source-over";
  }

  if(pal.stars > 0.02){
    g.fillStyle = "#fff";
    for(const s of STARS){
      const a = Math.min(1, pal.stars * (0.4 + 0.3 * Math.sin(sec * 1.2 + s.p)) * (1 - s.y) * (1 + 0.9 * vibe));
      if(a < 0.03) continue;
      g.globalAlpha = a; g.fillRect(mod(s.x * W - world * 0.006 * s.r, W), s.y * gy, s.r, s.r);
    }
    g.globalAlpha = 1;
  }

  g.globalCompositeOperation = "lighter";
  if(w.cosmos > 0.01) drawNebula(g, v, w.cosmos);
  if(w.aurora > 0.01) drawAurora(g, v, w.aurora);
  g.globalCompositeOperation = "source-over";
  if(w.storm > 0.01) drawLightning(g, v, w.storm);

  g.save();
  if(vibe > 0.02){ const k = 1 + 0.02 * vibe; g.translate(W / 2, gy * 0.45); g.scale(k, k); g.translate(-W / 2, -gy * 0.45); }
  if(typeof Look !== "undefined"){ Look.rays(g, v, clamp(1 - w.cosmos - w.storm, 0, 1)); }
  drawSun(g, v, clamp(1 - w.cosmos - w.storm, 0, 1));
  if(typeof Look !== "undefined") Look.clouds(g, v);
  if(w.cosmos > 0.01) drawPlanet(g, v, w.cosmos);
  if(w.digital > 0.01) drawDigital(g, v, w.digital);
  extraPass(g, v, "sky");
  g.restore();

  // the ground layers jump up from the horizon on the beat (anchored at the track, so the
  // runner's ground line never moves)
  // drawn into the lighting layer (js/look.js: shading, depth fog, rim light), or straight onto g when off
  const lg = typeof Look !== "undefined" ? Look.begin(g) : g;
  lg.save();
  if(vibe > 0.02){ lg.translate(W / 2, gy); lg.scale(1 + 0.012 * vibe, 1 + 0.07 * vibe); lg.translate(-W / 2, -gy); }
  // four ridge layers fading into the haze (atmospheric perspective)
  if(w.abyss > 0.01) drawAbyssRays(lg, v, w.abyss);
  if(w.isles > 0.01) drawIsles(lg, v, w.isles);
  let hide = 0; for(const k in EXTRA) hide += (EXTRA[k].mount || 0) * (w[k] || 0);
  const mount = clamp(1 - w.city * 0.75 - w.ocean * 0.3 - w.mirage - w.abyss * 0.9 - w.isles * 0.95 - hide, 0, 1);
  const depths = [[0.03, 0.35, 120, 1.3, 0.8], [0.07, 0.55, 90, 4.1, 0.86], [0.13, 0.75, 70, 2.2, 0.92], [0.22, 1, 45, 5.7, 0.97]];
  const T = typeof Terrain !== "undefined" && Terrain.on() ? Terrain : null, jk = T ? T.jagAmount(pal) : 0;
  for(const [par, depth, amp, seed, base] of depths){
    if(mount < 0.02) break;
    const col = mixRgb(pal.haze, pal.ridge, depth), off = world * par;
    const a = amp * S * (1 + w.aurora * 0.6), jag = jk * a * (depth < 0.6 ? 0.22 : 0.13);
    const yAt = x => gy * base - ridgeY(x + off, seed, a) - a * 0.4 - (jag ? jag * T.jag((x + off) / 34 + seed * 5) : 0);
    lg.fillStyle = css(col, mount); lg.beginPath(); lg.moveTo(-10, gy);
    for(let x = -10; x <= W + 16; x += 16) lg.lineTo(x, yAt(x));
    lg.lineTo(W + 16, gy); lg.closePath(); lg.fill();
    if(T) T.detail(lg, v, yAt, depth, col, mount, off, gy * base - a * 0.4, a * 1.2);   // strata, snow, trees, rocks… (js/terrain.js)
  }
  if(w.ocean > 0.01) drawOcean(lg, v, w.ocean);
  if(w.city > 0.01) drawCity(lg, v, w.city);
  if(w.sakura > 0.01) drawSakura(lg, v, w.sakura);
  if(w.mirage > 0.01) drawDunes(lg, v, w.mirage);
  if(w.abyss > 0.01) drawReef(lg, v, w.abyss);
  if(w.canopy > 0.01) drawCanopy(lg, v, w.canopy);
  if(w.drive > 0.01) drawDrive(lg, v, w.drive);
  extraPass(lg, v, "ground");
  lg.restore();
  if(lg !== g) Look.end(g, v, lg);

  // ground haze to seat everything on the horizon (flashes on the beat)
  const hz = g.createLinearGradient(0, gy - 70 * S, 0, gy);
  hz.addColorStop(0, css(pal.haze, 0)); hz.addColorStop(1, css(pal.haze, Math.min(0.75, 0.35 + 0.3 * vibe)));
  g.fillStyle = hz; g.fillRect(0, gy - 70 * S, W, 70 * S);

  if(w.aurora > 0.01) drawSnow(g, v, w.aurora);
  if(w.sakura > 0.01) drawPetals(g, v, w.sakura);
  if(w.inferno > 0.01) drawEmbers(g, v, w.inferno);
  if(w.storm > 0.01) drawRain(g, v, w.storm);
  if(w.abyss > 0.01) drawBubbles(g, v, w.abyss);
  if(w.canopy > 0.01) drawFireflies(g, v, w.canopy);
  g.save();
  if(vibe > 0.02){ const k = 1 + 0.025 * vibe; g.translate(W / 2, gy * 0.5); g.scale(k, k); g.translate(-W / 2, -gy * 0.5); }
  extraPass(g, v, "fx");
  g.restore();
}

function drawSun(g, v, vis){
  if(vis < 0.01) return;
  const { pal, gy, pulse, bass } = v, [fx, fy, r0] = pal.sun;
  if(r0 < 1) return;
  const lp = FX.lpulse || 0;
  const r = (r0 + 4 * pulse + 6 * bass + 8 * lp) * S, sx = W * fx, sy = gy * fy;
  g.globalAlpha = vis;
  const halo = g.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * 4.5);
  halo.addColorStop(0, css(pal.sunB, 0.35 + 0.25 * lp)); halo.addColorStop(0.4, css(pal.sunB, 0.08 + 0.08 * lp)); halo.addColorStop(1, css(pal.sunB, 0));
  g.fillStyle = halo; g.fillRect(sx - r * 4.5, sy - r * 4.5, r * 9, r * 9);
  const body = g.createRadialGradient(sx, sy - r * 0.3, r * 0.1, sx, sy, r);
  body.addColorStop(0, css(pal.sunA)); body.addColorStop(1, css(mixRgb(pal.sunA, pal.sunB, 0.6)));
  g.fillStyle = body; g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1;
}

function drawAurora(g, v, wt){
  const { gy, sec, pal } = v;
  for(let j = 0; j < 3; j++){
    const top = gy * (0.1 + j * 0.08), hgt = (120 + j * 30) * S;
    const grad = g.createLinearGradient(0, top - 50 * S, 0, top + hgt);
    const col = j === 1 ? pal.accent : pal.sunB;
    grad.addColorStop(0, css(col, 0)); grad.addColorStop(0.3, css(col, 0.22 * wt)); grad.addColorStop(1, css(col, 0));
    g.fillStyle = grad; g.beginPath();
    const yAt = x => top + Math.sin(x * 0.003 + sec * 0.25 + j * 2) * 40 * S + Math.sin(x * 0.009 - sec * 0.18 + j) * 14 * S;
    g.moveTo(0, yAt(0));
    for(let x = 0; x <= W + 20; x += 20) g.lineTo(x, yAt(x));
    for(let x = W + 20; x >= 0; x -= 20) g.lineTo(x, yAt(x) + hgt);
    g.closePath(); g.fill();
  }
}

function drawNebula(g, v, wt){
  const { gy, sec, pal } = v;
  [[0.22, 0.28, pal.crystal], [0.55, 0.15, pal.sunB], [0.86, 0.32, pal.accent]].forEach(([fx, fy, col], i) => {
    const x = W * fx + Math.sin(sec * 0.05 + i) * 30 * S, y = gy * fy, r = 220 * S;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, css(col, 0.14 * wt)); gr.addColorStop(1, css(col, 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  });
}

function drawPlanet(g, v, wt){
  const { gy, sec, pal } = v, x = W * 0.74, y = gy * 0.4, r = 56 * S;
  g.globalAlpha = wt;
  const body = g.createRadialGradient(x - r * 0.45, y - r * 0.45, r * 0.1, x, y, r);
  body.addColorStop(0, css(pal.sunA)); body.addColorStop(0.55, css(pal.sunB)); body.addColorStop(1, css(pal.sky[1]));
  g.fillStyle = body; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.save(); g.translate(x, y); g.rotate(-0.32 + Math.sin(sec * 0.05) * 0.03);
  g.strokeStyle = css(pal.sunA, 0.55); g.lineWidth = 2 * S;
  g.beginPath(); g.ellipse(0, 0, r * 1.9, r * 0.36, 0, Math.PI * 0.04, Math.PI * 0.96, true); g.stroke();
  g.strokeStyle = css(pal.sunA, 0.2); g.lineWidth = 6 * S;
  g.beginPath(); g.ellipse(0, 0, r * 2.15, r * 0.42, 0, Math.PI * 0.04, Math.PI * 0.96, true); g.stroke();
  g.restore();
  g.globalAlpha = 1;
}

function drawCity(g, v, wt){
  const { gy, world, pal, sec } = v;
  const layers = [[0.05, 52, 0.1, 0.3, 0.45], [0.11, 60, 0.1, 0.38, 0.72], [0.2, 72, 0.08, 0.46, 1]];
  for(const [par, u, hMin, hMax, depth] of layers){
    const unit = u * S, off = world * par, i0 = Math.floor(off / unit) - 1, i1 = i0 + Math.ceil(W / unit) + 2;
    const col = css(mixRgb(pal.haze, pal.ridge, depth), wt);
    for(let i = i0; i <= i1; i++){
      const hs = hash(i * 3.1 + par * 100); if(hs < 0.1) continue;
      const bw = unit * (0.58 + hash(i + 7) * 0.36), bh = gy * (hMin + hs * (hMax - hMin)), x = i * unit - off, y = gy - bh;
      g.fillStyle = col; g.fillRect(x, y, bw, bh);
      if(hash(i + 11) > 0.65) g.fillRect(x + bw * 0.4, y - 14 * S, 2 * S, 14 * S); // antenna
      if(depth === 1){
        // sparse warm/cool windows + aviation lights
        const cols = Math.max(2, Math.floor(bw / (12 * S))), rows = Math.floor(bh / (16 * S));
        for(let r = 1; r < rows; r++) for(let c = 0; c < cols; c++){
          const h2 = hash(i * 97 + r * 13 + c * 7); if(h2 < 0.72) continue;
          g.fillStyle = css(h2 > 0.93 ? pal.crystal2 : pal.accent, wt * 0.45);
          g.fillRect(x + 4 * S + c * (bw - 8 * S) / cols, y + r * 16 * S, 3 * S, 5 * S);
        }
        if(hs > 0.75 && Math.sin(sec * 3 + i) > 0.6){ g.fillStyle = `rgba(255,70,70,${wt})`; g.fillRect(x + bw * 0.4 - S, y - 16 * S, 4 * S, 3 * S); }
      }
    }
  }
}

function drawOcean(g, v, wt){
  const { gy, sec, pal } = v, top = gy * 0.82;
  const sg = g.createLinearGradient(0, top, 0, gy);
  sg.addColorStop(0, css(pal.haze, wt)); sg.addColorStop(1, css(mixRgb(pal.sky[1], pal.floor, 0.5), wt));
  g.fillStyle = sg; g.fillRect(0, top, W, gy - top);
  const fx = pal.sun[0];
  for(let i = 0; i < 18; i++){
    const y = top + (gy - top) * (i / 18), wd = (18 + i * 6) * S * (0.6 + 0.4 * Math.sin(sec * 2.2 + i));
    g.fillStyle = css(pal.sunA, wt * 0.4 * (1 - i / 20));
    g.fillRect(W * fx - wd / 2 + Math.sin(sec * 1.4 + i * 1.7) * 6 * S, y, wd, 1.5 * S);
  }
  g.strokeStyle = css(pal.sunA, 0.12 * wt); g.lineWidth = 1;
  for(let j = 0; j < 5; j++){
    const y0 = top + (gy - top) * (0.12 + j * 0.2); g.beginPath();
    for(let x = 0; x <= W + 16; x += 16){ const y = y0 + Math.sin(x * 0.018 + sec * (1 + j * 0.3) + j) * 2 * S; x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
}

const GLYPHS = "01ABCDEF<>/=+*#";
function drawDigital(g, v, wt){
  const { gy, sec, pal } = v, step = 30 * S, cols = Math.ceil(W / step), ch = 16 * S;
  g.font = `500 ${Math.round(12 * S)}px "JetBrains Mono", monospace`; g.textAlign = "center"; g.textBaseline = "top";
  for(let c = 0; c < cols; c++){
    if(hash(c + 0.5) < 0.35) continue;
    const sp = (40 + hash(c) * 70) * S, len = 5 + Math.floor(hash(c + 3) * 8);
    const head = mod(hash(c + 7) * gy * 2 + sec * sp, gy + len * ch * 2) - len * ch, x = c * step + step / 2;
    for(let k = 0; k < len; k++){
      const y = head - k * ch; if(y < -ch || y > gy * 0.95) continue;
      g.fillStyle = css(k === 0 ? pal.sunA : pal.accent, wt * (k === 0 ? 0.55 : 0.28 * (1 - k / len)));
      g.fillText(GLYPHS[Math.floor(hash(c * 31 + k + Math.floor(sec * 4 + c)) * GLYPHS.length)], x, y);
    }
  }
}

function drawLightning(g, v, wt){
  const { gy, pulse, beatIdx } = v;
  if(!(pulse > 0.35 && hash(beatIdx * 7.7) > 0.6) || Settings.reduceFlash) return;
  const a = wt * pulse;
  g.fillStyle = `rgba(200,215,255,${0.12 * a})`; g.fillRect(0, 0, W, gy);
  let x = W * (0.15 + hash(beatIdx) * 0.7), y = 0;
  g.strokeStyle = `rgba(235,240,255,${0.9 * a})`; g.lineWidth = 2 * S;
  g.beginPath(); g.moveTo(x, y);
  for(let k = 1; k <= 12; k++){ x += (hash(beatIdx * 13 + k) - 0.5) * 60 * S; y = gy * 0.7 * k / 12; g.lineTo(x, y); }
  g.stroke();
}

function drawRain(g, v, wt){
  const { sec } = v;
  g.strokeStyle = `rgba(190,205,240,${0.22 * wt})`; g.lineWidth = 1 * S; g.beginPath();
  for(let i = 0; i < 120; i++){
    const sp = (900 + hash(i + 3) * 400) * S;
    const y = mod(hash(i + 9) * H + sec * sp, H + 40) - 20, x = mod(hash(i) * W * 1.3 - y * 0.25 - sec * 160 * S, W + 40) - 20;
    g.moveTo(x, y); g.lineTo(x - 4 * S, y + 16 * S);
  }
  g.stroke();
}

function drawSakura(g, v, wt){
  const { gy, pal, world } = v, unit = 160 * S, off = world * 0.2;
  const i0 = Math.floor(off / unit) - 1, i1 = i0 + Math.ceil(W / unit) + 2;
  for(let i = i0; i <= i1; i++){
    if(hash(i + 0.3) < 0.35) continue;
    const x = i * unit - off + hash(i + 1) * 40 * S, h = (60 + hash(i + 2) * 60) * S, lean = (hash(i + 4) - 0.5) * 24 * S;
    g.strokeStyle = css(pal.ridge, wt); g.lineWidth = 5 * S; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, gy); g.quadraticCurveTo(x + lean * 0.3, gy - h * 0.5, x + lean, gy - h); g.stroke();
    for(let k = 0; k < 7; k++){
      const cx = x + lean + (hash(i * 7 + k) - 0.5) * 64 * S, cy = gy - h + (hash(i * 9 + k) - 0.6) * 36 * S, r = (14 + hash(i * 3 + k) * 14) * S;
      g.fillStyle = css(mixRgb(pal.crystal, pal.sunA, hash(i + k) * 0.5), 0.8 * wt); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    }
  }
  g.lineCap = "butt";
}
function drawPetals(g, v, wt){
  const { sec, pal, world } = v;
  g.fillStyle = css(pal.crystal2, 0.7 * wt);
  for(let i = 0; i < 50; i++){
    const x = mod(hash(i) * W * 1.3 - sec * (30 + hash(i + 2) * 40) * S - world * 0.08, W + 40) - 20;
    const y = mod(hash(i + 5) * H + sec * (24 + hash(i + 6) * 30) * S, H);
    g.save(); g.translate(x, y); g.rotate(sec * 1.5 + i); g.beginPath(); g.ellipse(0, 0, 3.5 * S, 1.8 * S, 0, 0, 7); g.fill(); g.restore();
  }
}
function drawSnow(g, v, wt){
  const { sec, world } = v;
  g.fillStyle = `rgba(235,255,250,${0.55 * wt})`;
  for(let i = 0; i < 70; i++){
    const r = (1 + hash(i + 7) * 1.6) * S;
    const x = mod(hash(i) * W * 1.3 - world * 0.06 * r / S + Math.sin(sec * 0.8 + i) * 16 * S, W + 20) - 10;
    g.fillRect(x, mod(hash(i + 9) * H + sec * (20 + hash(i + 3) * 40) * S, H), r, r);
  }
}
function drawEmbers(g, v, wt){
  const { sec, pal } = v;
  g.globalCompositeOperation = "lighter";
  for(let i = 0; i < 60; i++){
    const y = H - mod(hash(i + 9) * H + sec * (30 + hash(i + 3) * 70) * S, H * 1.1);
    const x = mod(hash(i) * W + Math.sin(sec * 1.2 + i) * 24 * S - sec * 30 * S, W), r = (1.2 + hash(i + 7) * 2) * S;
    g.fillStyle = css(hash(i + 2) > 0.5 ? pal.sunB : pal.accent, wt * 0.5 * (y / H));
    g.fillRect(x, y, r, r);
  }
  g.globalCompositeOperation = "source-over";
}

/** The track: a lit surface with beat notches and a soft sky reflection. */
function drawFloor(g, v){
  const { pal, gy, pulse, world, beatXs, hyper } = v, trackH = 14 * S;
  const fl = g.createLinearGradient(0, gy, 0, H);
  fl.addColorStop(0, css(mixRgb(pal.floor, pal.haze, 0.25))); fl.addColorStop(0.3, css(pal.floor)); fl.addColorStop(1, css(mixRgb(pal.floor, [0, 0, 0], 0.6)));
  g.fillStyle = fl; g.fillRect(-60, gy, W + 120, H - gy + 60);

  // sun reflection streak
  if(pal.sun[2] > 1){
    const rg = g.createLinearGradient(0, gy, 0, H);
    rg.addColorStop(0, css(pal.sunB, 0.18 * (1 - pal.w.cosmos))); rg.addColorStop(1, css(pal.sunB, 0));
    g.fillStyle = rg; g.fillRect(W * pal.sun[0] - 40 * S, gy, 80 * S, H - gy);
  }
  // receding lane lines (very subtle)
  g.strokeStyle = css(pal.line, 0.06 + 0.06 * hyper); g.lineWidth = 1;
  for(let i = -6; i <= 6; i++){ const x = W / 2 + i * W * 0.12; g.beginPath(); g.moveTo(W / 2 + (x - W / 2) * 0.3, gy + trackH); g.lineTo(W / 2 + (x - W / 2) * 3, H); g.stroke(); }
  const ph = mod(world / (220 * S), 1);
  for(let i = 0; i < 6; i++){
    const z = (i + ph) / 6, yy = gy + trackH + (H - gy - trackH) * z * z;
    g.globalAlpha = z * 0.5; g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke();
  }
  g.globalAlpha = 1;

  // track slab
  const tg = g.createLinearGradient(0, gy, 0, gy + trackH);
  tg.addColorStop(0, css(mixRgb(pal.floor, pal.line, 0.25))); tg.addColorStop(1, css(pal.floor));
  g.fillStyle = tg; g.fillRect(-20, gy, W + 40, trackH);
  // beat notches
  g.fillStyle = css(pal.line, 0.5);
  for(const x of beatXs) g.fillRect(x - 1 * S, gy + 3 * S, 2 * S, trackH - 6 * S);
  // lit edge
  g.fillStyle = css(pal.line, 0.75 + 0.25 * pulse);
  g.fillRect(-20, gy - 1 * S, W + 40, 2 * S);
  const eg = g.createLinearGradient(0, gy - 14 * S, 0, gy);
  eg.addColorStop(0, css(pal.line, 0)); eg.addColorStop(1, css(pal.line, 0.12 + 0.12 * pulse + 0.2 * hyper + 0.18 * (FX.lpulse || 0)));
  g.fillStyle = eg; g.fillRect(-20, gy - 14 * S, W + 40, 14 * S);
}

/** Run one drawing pass of every registered extra world that is currently visible. */
function extraPass(g, v, pass){
  if(typeof EXTRA === "undefined") return;
  for(const k in EXTRA){
    const wt = v.pal.w[k] || 0, fn = EXTRA[k][pass];
    if(wt > 0.01 && fn){ g.save(); fn(g, v, wt); g.restore(); }
  }
}
