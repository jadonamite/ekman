"use client";

import { useMemo } from "react";
import { GLYPH_ROWS, textDots } from "@/lib/dots";
import { DotField } from "./dot-field";

/** A figure written in dots, on a grid at least `minCols` wide. */
export function DotText({
  text,
  minCols,
  label,
  tone = "ink",
  className,
}: {
  text: string;
  minCols: number;
  label?: string;
  tone?: string;
  className?: string;
}) {
  const { cols, dots } = useMemo(() => textDots(text, tone, minCols), [text, tone, minCols]);
  return <DotField cols={cols} rows={GLYPH_ROWS} dots={dots} label={label} className={className} />;
}
