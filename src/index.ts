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

console.log(await getBioHtml("@logn:zirco.dev"));

// Extract all matrix: or matrix.to links, find the one for Ring4440's room ID, and extract its to neighbors
