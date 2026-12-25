import { createServer, type OutgoingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

type Changes = {
  /** Sent with everything */
  headers?: OutgoingHttpHeaders;
  /** What to add to the end of a file, by its path */
  added?: (path: string) => string;
};

/** The app at an address of its own, served a little differently than by the server of the tests */
export async function serve(
  app: string,
  { headers = {}, added = () => "" }: Changes,
) {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, app);
    const answer = await fetch(new URL(pathname, app));
    const type = answer.headers.get("content-type");
    response.writeHead(answer.status, {
      ...(type && { "content-type": type }),
      "cache-control": "no-cache",
      ...headers,
    });
    response.end(
      Buffer.concat([
        Buffer.from(await answer.arrayBuffer()),
        Buffer.from(added(pathname)),
      ]),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    [Symbol.asyncDispose]: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
