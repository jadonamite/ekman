import { parseArgs } from "node:util";

/** Parses flags strictly, exiting with the usage text on a mistake or --help. */
export function parse(usage, options, allowPositionals = false) {
  try {
    const { values, positionals } = parseArgs({
      options: { ...options, help: { type: "boolean" } },
      allowPositionals,
    });
    if (values.help) {
      console.log(usage);
      process.exit(0);
    }
    return { ...values, positionals };
  } catch (err) {
    console.error(`${err.message}\n\n${usage}`);
    process.exit(2);
  }
}
