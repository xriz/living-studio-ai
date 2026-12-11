import type { Opening, Plan, Room, Wall } from "./plan.ts";

const wall = (id: string, x1: number, y1: number, x2: number, y2: number, thickness: number): Wall =>
  ({ id, x1, y1, x2, y2, thickness, confidence: 1 });
const gap = (wall_id: string, kind: Opening["kind"], offset: number, width: number): Opening =>
  ({ id: `${wall_id}-${offset}`, wall_id, kind, offset, width, hinge: "start", swing: 1, confidence: 1 });
const room = (id: string, name: string, fn: string, x0: number, y0: number, x1: number, y1: number): Room =>
  ({ id, name, function: fn, polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], confidence: 1 });

/** Invented example flat, 10 x 8 m plus balcony, not taken from any floor plan. Units are metres. */
export const SAMPLE: Plan = {
  page: 0, width: 11.5, height: 8, source: "vector", m_per_pt: 1, scale_source: null, ceiling_height: 2.6, ceiling_assumed: true,
  walls: [
    wall("north", 0, 0, 10, 0, 0.3), wall("south", 0, 8, 10, 8, 0.3), wall("west", 0, 0, 0, 8, 0.3), wall("east", 10, 0, 10, 8, 0.3),
    wall("middle", 6, 0, 6, 8, 0.15), wall("living-south", 0, 5, 6, 5, 0.15), wall("bedroom-south", 6, 4, 10, 4, 0.15), wall("kitchen-east", 3.2, 5, 3.2, 8, 0.15),
    wall("balcony-north", 10, 0.8, 11.5, 0.8, 0.1), wall("balcony-east", 11.5, 0.8, 11.5, 3.4, 0.1), wall("balcony-south", 10, 3.4, 11.5, 3.4, 0.1),
  ],
  openings: [
    gap("north", "window", 3, 2.4), gap("north", "window", 8, 1.8), gap("west", "window", 2.5, 1.6), gap("west", "window", 6.5, 1.2), gap("east", "window", 6, 0.8),
    gap("east", "door", 2, 0.9), gap("south", "door", 4.6, 1), gap("middle", "door", 2.5, 0.9), gap("middle", "door", 6.5, 0.8), gap("living-south", "door", 4.6, 0.9), gap("living-south", "opening", 1.6, 1.2),
  ],
  rooms: [
    room("living", "Wohnen", "living", 0.15, 0.15, 5.925, 4.925), room("kitchen", "Küche", "kitchen", 0.15, 5.075, 3.125, 7.85),
    room("hall", "Flur", "hall", 3.275, 5.075, 5.925, 7.85), room("bedroom", "Schlafen", "bedroom", 6.075, 0.15, 9.85, 3.925),
    room("bath", "Bad", "bathroom", 6.075, 4.075, 9.85, 7.85),
    room("balcony", "Balkon", "balcony", 10.15, 0.85, 11.45, 3.35),
  ],
  fixtures: [], warnings: [], confirmed: true, schema_version: 2, zones: [], roofs: [], roof_openings: [],
};

/** Invented attic, 9 x 7 m: open living room with three uses, gable roof of 40 degrees, a dormer and two skylights. */
export const ATTIC: Plan = {
  ...SAMPLE, width: 9, height: 7, ceiling_height: 2.7, ceiling_assumed: false,
  walls: [
    wall("north", 0, 0, 9, 0, 0.3), wall("south", 0, 7, 9, 7, 0.3), wall("west", 0, 0, 0, 7, 0.3), wall("east", 9, 0, 9, 7, 0.3),
    wall("middle", 6, 0, 6, 7, 0.15), wall("bath-north", 6, 4, 9, 4, 0.15),
  ],
  openings: [
    gap("west", "window", 2.5, 1.6), gap("east", "window", 2.2, 1.2), gap("north", "window", 2, 1.6),
    gap("middle", "door", 3.2, 0.9), gap("bath-north", "door", 1.5, 0.8), gap("west", "door", 4, 0.9),
  ],
  rooms: [
    room("open", "Wohnen / Essen / Küche", "living", 0.15, 0.15, 5.925, 6.85), room("bedroom", "Schlafen", "bedroom", 6.075, 0.15, 8.85, 3.925), room("bath", "Bad", "bathroom", 6.075, 4.075, 8.85, 6.85),
  ],
  zones: [
    { id: "cook", room_id: "open", name: "Küche", function: "kitchen", polygon: [[3.4, 3.7], [5.925, 3.7], [5.925, 6.85], [3.4, 6.85]], confidence: 1 },
    { id: "eat", room_id: "open", name: "Essen", function: "dining", polygon: [[0.15, 3.7], [3.4, 3.7], [3.4, 6.85], [0.15, 6.85]], confidence: 1 },
    { id: "live", room_id: "open", name: "Wohnen", function: "living", polygon: [[0.15, 0.15], [5.925, 0.15], [5.925, 3.7], [0.15, 3.7]], confidence: 1 },
  ],
  roofs: [
    { id: "slope-north", x1: 0, y1: 0.15, x2: 9, y2: 0.15, side: 1, knee: 1, pitch: 40, confidence: 1 },
    { id: "slope-south", x1: 0, y1: 6.85, x2: 9, y2: 6.85, side: -1, knee: 1, pitch: 40, confidence: 1 },
  ],
  roof_openings: [
    { id: "dormer", roof_id: "slope-north", kind: "dormer", offset: 2, width: 2.2, start: -0.4, depth: 2.2, height: 2.4, confidence: 1 },
    { id: "light-kitchen", roof_id: "slope-south", kind: "skylight", offset: 4.8, width: 0.8, start: 0.5, depth: 0.9, height: 0, confidence: 1 },
    { id: "light-bath", roof_id: "slope-south", kind: "skylight", offset: 7.5, width: 0.8, start: 0.5, depth: 0.9, height: 0, confidence: 1 },
  ],
};
