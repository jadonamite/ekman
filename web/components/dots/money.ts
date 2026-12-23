export const units = (raw: string | bigint) => Number(BigInt(raw)) / 10_000_000;
export const money = (v: number) => Math.floor(v).toLocaleString("en-US");
