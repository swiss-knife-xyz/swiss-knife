import { fetchSourcifyLayout } from "@/lib/storage/sourcify";
import { StorageError } from "@/lib/storage/model";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const chain = url.searchParams.get("chainId") ?? "";
  const address = url.searchParams.get("address") ?? "";
  if (
    !/^[1-9]\d{0,15}$/.test(chain) ||
    !Number.isSafeInteger(Number(chain)) ||
    !/^0x[\da-fA-F]{40}$/.test(address)
  )
    return Response.json(
      { error: "Invalid contract identity." },
      { status: 400 }
    );
  try {
    const artifact = await fetchSourcifyLayout(
      Number(chain),
      address,
      request.signal
    );
    return Response.json(artifact, {
      headers: { "Cache-Control": "private, max-age=300" },
    });
  } catch (error) {
    const unavailable =
      error instanceof StorageError && error.code === "UNSUPPORTED";
    return Response.json(
      {
        error:
          error instanceof StorageError
            ? error.message
            : "Storage layout provider unavailable.",
        unavailable,
      },
      { status: unavailable ? 404 : 502 }
    );
  }
}
