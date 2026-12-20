// Command-line arguments: --flag value pairs -> object; bare words -> _
export function flags(args) {
  const out = { _: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) out[args[i].slice(2)] = args[i + 1]?.startsWith('--') || args[i + 1] === undefined ? true : args[++i];
    else out._.push(args[i]);
  }
  return out;
}
