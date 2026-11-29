
export default {
  async fetch(request: Request, env: { ASSETS: { fetch: (request: Request) => Promise<Response> } }): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      return Response.json(
        { error: "API endpoint not implemented yet." },
        { status: 404 }
      );
    }

    return env.ASSETS.fetch(request);
  },
};
