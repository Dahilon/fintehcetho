import "server-only";

type ReadJsonResult =
  | { ok: true; value: unknown }
  | { ok: false; error: string; status: 400 | 413 };

export async function readBoundedJson(
  request: Request,
  maximumLength = 16_384,
): Promise<ReadJsonResult> {
  const contentLength = request.headers.get("content-length");
  const declaredLength = contentLength === null ? null : Number(contentLength);

  if (
    declaredLength !== null &&
    Number.isFinite(declaredLength) &&
    declaredLength > maximumLength
  ) {
    return { ok: false, error: "The request is too large.", status: 413 };
  }

  const rawBody = await request.text();

  if (rawBody.length > maximumLength) {
    return { ok: false, error: "The request is too large.", status: 413 };
  }

  try {
    return { ok: true, value: JSON.parse(rawBody) as unknown };
  } catch {
    return { ok: false, error: "Enter valid request details.", status: 400 };
  }
}
