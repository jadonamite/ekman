"use client";

import { useEffect, useRef } from "react";
import type { Dot } from "@/lib/dots";

const FADE_MS = 260;
const FALL_MS = 520;

interface Cell {
  from: Dot;
  to: Dot;
  at: number;
}

const easeOut = (p: number) => 1 - (1 - p) ** 3;

/**
 * A grid of dots on a canvas. Dots that light up fade in column by column, or drop into
 * place with `motion="fall"`. Changes appear at once under reduced motion.
 */
export function DotField({
  cols,
  rows,
  dots,
  label,
  motion = "fade",
  shape = "dot",
  className = "",
}: {
  cols: number;
  rows: number;
  dots: Dot[];
  label?: string;
  motion?: "fade" | "fall";
  shape?: "dot" | "block";
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cells = useRef<{ cols: number; list: Cell[] }>({ cols: 0, list: [] });
  const paint = useRef<() => void>(() => {});

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = performance.now();
    const before = cells.current.cols === cols ? cells.current.list : [];
    const list = dots.map((to, i): Cell => {
      const old = before[i];
      if (old && old.to === to) return old;
      const lit = Boolean(to) && !old?.to;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const wait = still ? -1e6 : !lit ? 0 : motion === "fall" ? (rows - row) * 26 + ((i * 7919) % 97) * 2 : col * 9;
      return { from: old?.to ?? null, to, at: now + wait };
    });
    cells.current = { cols, list };

    const css = getComputedStyle(el);
    const colours = new Map<string, string>();
    const colour = (tone: string) => {
      if (!colours.has(tone)) colours.set(tone, css.getPropertyValue(`--${tone}`).trim() || "#ffffff");
      return colours.get(tone)!;
    };

    let frame = 0;
    const draw = () => {
      const time = performance.now();
      const ratio = window.devicePixelRatio || 1;
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (el.width !== Math.round(width * ratio) || el.height !== Math.round(height * ratio)) {
        el.width = Math.round(width * ratio);
        el.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const pitch = width / cols;
      const size = pitch * (shape === "block" ? 0.84 : 0.74);
      let moving = false;

      const dot = (tone: string, strength: number, x: number, y: number) => {
        const [name, alpha = "1"] = tone.split("/");
        ctx.globalAlpha = Number(alpha) * strength;
        ctx.fillStyle = colour(name);
        ctx.beginPath();
        ctx.roundRect(x - size / 2, y - size / 2, size, size, shape === "block" ? size * 0.28 : size / 2);
        ctx.fill();
      };

      list.forEach((cell, i) => {
        if (cell.to === undefined) return;
        const x = ((i % cols) + 0.5) * pitch;
        const y = (Math.floor(i / cols) + 0.5) * pitch;
        dot("dot-off", 1, x, y);
        const falls = motion === "fall" && Boolean(cell.to) && !cell.from;
        const p = Math.min(1, Math.max(0, (time - cell.at) / (falls ? FALL_MS : FADE_MS)));
        if (p < 1) moving = true;
        if (cell.from && p < 1) dot(cell.from, 1 - easeOut(p), x, y);
        if (!cell.to || p === 0) return;
        if (falls) dot(cell.to, Math.min(1, p * 4), x, y - (1 - p * p) * (y + pitch));
        else dot(cell.to, easeOut(p), x, y);
      });
      ctx.globalAlpha = 1;
      if (moving) frame = requestAnimationFrame(draw);
    };
    paint.current = () => {
      cancelAnimationFrame(frame);
      draw();
    };
    paint.current();
    return () => cancelAnimationFrame(frame);
  }, [cols, rows, dots, motion, shape]);

  useEffect(() => {
    if (!canvas.current) return;
    const observer = new ResizeObserver(() => paint.current());
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);

  return (
    <canvas
      ref={canvas}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`block w-full ${className}`}
      style={{ aspectRatio: `${cols} / ${rows}` }}
    />
  );
}
