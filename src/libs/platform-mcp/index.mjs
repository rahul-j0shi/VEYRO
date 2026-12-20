// A minimal MCP server over stdio (newline-delimited JSON-RPC 2.0), enough for Claude Code to
// list and call a few tools. No dependency: VEYRO's tools are small and only Claude Code talks to them.
// https://modelcontextprotocol.io/specification : initialize, tools/list, tools/call, ping.
import { createInterface } from 'node:readline';

export const PROTOCOL_VERSION = '2025-06-18';

/**
 * @param {{ name: string, version: string, tools: Array<{ name: string, description: string, inputSchema: object, handler: (args: object) => string | Promise<string> }> }} spec
 * @returns {{ handle: (msg: object) => Promise<object | null>, listen: (input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream) => void }}
 */
export function createServer({ name, version, tools }) {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
  const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  async function handle(msg) {
    const { id, method, params = {} } = msg ?? {};
    const isRequest = id !== undefined && id !== null;
    if (method === 'initialize') {
      return ok(id, { protocolVersion: params.protocolVersion ?? PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name, version } });
    }
    if (method === 'ping') return ok(id, {});
    if (method === 'tools/list') {
      return ok(id, { tools: tools.map(({ name: n, description, inputSchema }) => ({ name: n, description, inputSchema })) });
    }
    if (method === 'tools/call') {
      const tool = byName.get(params.name);
      if (!tool) return err(id, -32602, `unknown tool ${params.name}`);
      try {
        const text = await tool.handler(params.arguments ?? {});
        // One text block and no structuredContent: what --permission-prompt-tool requires.
        return ok(id, { content: [{ type: 'text', text: String(text) }] });
      } catch (e) {
        return ok(id, { content: [{ type: 'text', text: String(e?.message ?? e) }], isError: true });
      }
    }
    if (!isRequest) return null; // notifications (initialized, cancelled) need no answer
    return err(id, -32601, `method not found: ${method}`);
  }

  function listen(input = process.stdin, output = process.stdout) {
    createInterface({ input }).on('line', async (line) => {
      if (!line.trim()) return;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        output.write(`${JSON.stringify(err(null, -32700, 'parse error'))}\n`);
        return;
      }
      const reply = await handle(msg);
      if (reply) output.write(`${JSON.stringify(reply)}\n`);
    });
  }

  return { handle, listen };
}
