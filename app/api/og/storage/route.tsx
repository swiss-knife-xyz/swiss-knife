import { renderToolOg } from "@/lib/toolOg";
export const runtime = "edge";
export async function GET() {
  return renderToolOg({
    title: "Storage Explorer",
    description: [
      "Inspect storage slots, packed variables,",
      "mappings and historical contract state.",
    ],
  });
}
