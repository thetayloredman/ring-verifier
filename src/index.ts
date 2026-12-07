const TARGET_ROOM_ID_NO_SIGIL = "l_iCBsK-Er0xJYltmyZUxhF9wIHCd2czcHgCtAezdFw";
const TARGET_ROOM_ALISES_NO_SIGIL = ["ring4440:zirco.dev"];
const KNOWN_ENTRYPOINTS = ["@logn:zirco.dev"];

import { writeFile } from "node:fs/promises";
import { REST, route } from "@matrix-nebu/api";

const rest = new REST("https://matrix.zirco.dev");

const GetProfile = route(
  "GET",
  "/_matrix/client/v3/profile/{userId}",
).response<{ [key: string]: unknown }>();

async function getBioHtml(userId: string) {
  const profile = await rest.request(GetProfile, { userId });
  const msc4440 = profile["gay.fomx.biography"] as any;
  const textBlock = msc4440?.["m.text"];
  const html = textBlock?.find?.(
    (block: any) => block.mimetype === "text/html",
  )?.body;
  return html;
}

const matrixURIExtractor =
  /"(matrix:(u|r|roomid)\/(.+?)|https:\/\/matrix\.to\/#\/([#@!])(.+?))"/g;

function extractNeighbors(html: string): [string, string] {
  const matches = [...html.matchAll(matrixURIExtractor)];
  // matches[n] = [full match, full URI, u|r|roomid|#|@|!, remainder]

  // find whichever match is for ring4440's room ID. presumably this lives in between the two user
  // links.
  const center = matches.findIndex(
    (match) =>
      (match[2] === "roomid" &&
        match[3]?.startsWith(TARGET_ROOM_ID_NO_SIGIL)) ||
      (match[2] === "r" &&
        TARGET_ROOM_ALISES_NO_SIGIL.some((alias) =>
          match[3]?.startsWith(alias),
        )) ||
      (match[4] === "!" && match[5]?.startsWith(TARGET_ROOM_ID_NO_SIGIL)) ||
      (match[4] === "#" &&
        TARGET_ROOM_ALISES_NO_SIGIL.some((alias) =>
          match[5]?.startsWith(alias),
        )),
  );

  if (center === -1) {
    console.log(matches);
    throw new Error("Could not find target room ID in bio");
  }

  let [left, right] = [matches[center - 1], matches[center + 1]];
  let leftUser, rightUser;

  if (left?.[2] !== "u" && left?.[4] !== "@") {
    throw new Error("Left neighbor is not a user link");
  } else leftUser = "@" + (left[2] === "u" ? left[3] : left[5]);

  if (right?.[2] !== "u" && right?.[4] !== "@") {
    throw new Error("Right neighbor is not a user link");
  } else rightUser = "@" + (right[2] === "u" ? right[3] : right[5]);

  return [leftUser, rightUser];
}

function fetchAndExtractNeighbors(userId: string) {
  return getBioHtml(userId).then(extractNeighbors);
}

const queue = [...KNOWN_ENTRYPOINTS];
const seen = new Set<string>();
const edges = {} as Record<string, string[]>;

while (true) {
  const userId = queue.shift();
  if (!userId) break;
  if (seen.has(userId)) continue;
  seen.add(userId);

  try {
    const [left, right] = await fetchAndExtractNeighbors(userId);
    edges[userId] = [left, right];
    queue.push(left, right);
  } catch (e) {
    console.error(`Error processing ${userId}:`, e);
  }
}

console.log("Edges:", edges);

function convertToUndirectedGraph(
  edges: Record<string, string[]>,
): Record<string, string[]> {
  // add reverse edges to make the graph undirected
  const undirectedEdges: Record<string, Set<string>> = {};

  for (const [user, neighbors] of Object.entries(edges)) {
    if (!undirectedEdges[user]) {
      undirectedEdges[user] = new Set();
    }
    for (const neighbor of neighbors) {
      undirectedEdges[user].add(neighbor);
      if (!undirectedEdges[neighbor]) {
        undirectedEdges[neighbor] = new Set();
      }
      undirectedEdges[neighbor].add(user);
    }
  }

  // convert sets back to arrays
  const undirectedGraph: Record<string, string[]> = {};
  for (const [user, neighborsSet] of Object.entries(undirectedEdges)) {
    undirectedGraph[user] = Array.from(neighborsSet);
  }

  return undirectedGraph;
}

const undirectedGraph = convertToUndirectedGraph(edges);

// users missing from the graph are those who appeared in the undirected graph but not in the original edges
const missingUsers = Object.keys(undirectedGraph).filter(
  (user) => !edges.hasOwnProperty(user),
);

if (missingUsers.length > 0) {
  console.warn("Couldn't find these users:", missingUsers);
}

// verify the graph forms a perfect ring by checking that each user has exactly two neighbors and
// that there are no disconnected components.
function verifyRingGraph(
  undirectedGraph: Record<string, string[]>,
): boolean | string {
  const visited = new Set<string>();

  function dfs(user: string) {
    if (visited.has(user)) return;
    visited.add(user);
    for (const neighbor of undirectedGraph[user]!) {
      dfs(neighbor);
    }
  }

  const startUser = Object.keys(undirectedGraph)[0]!;
  dfs(startUser);

  // Check if all users were visited and each user has exactly two neighbors
  const allVisited = visited.size === Object.keys(undirectedGraph).length;
  const allHaveTwoNeighbors = Object.values(undirectedGraph).every(
    (neighbors) => neighbors.length === 2,
  );

  if (!allVisited) {
    return "The graph is not fully connected.";
  }
  if (!allHaveTwoNeighbors) {
    return "Not all users have exactly two neighbors.";
  }

  return allVisited && allHaveTwoNeighbors;
}

function toDot(edges: Record<string, string[]>): string {
  const lines = [
    "digraph Ring4440 {",
    '  layout="circo";', // Arranges nodes in a clean circle
    '  node [shape=box, style="rounded,filled", fillcolor="#eef6ff", fontname="sans-serif"];',
  ];

  for (const [user, neighbors] of Object.entries(edges)) {
    for (const neighbor of neighbors) {
      lines.push(`  "${user}" -> "${neighbor}";`);
    }
  }

  lines.push("}");
  return lines.join("\n");
}

const isRing = verifyRingGraph(undirectedGraph);
console.log("Is the graph a perfect ring?", isRing);

const dotOutput = toDot(edges);
await writeFile("ring.dot", dotOutput);
console.log("Saved ring.dot");
