import {
  AlignJustify,
  ArrowUpRight,
  Circle,
  Minus,
  MousePointer2,
  MoveUpRight,
  Ruler,
  SeparatorVertical,
  Square,
  SquareArrowDown,
  SquareArrowUp,
  TrendingUp,
  Type,
  type LucideIcon,
} from "lucide-react";
import type { Tool } from "@/lib/chart/drawings";

export interface ToolDef {
  id: Tool;
  label: string;
  icon: LucideIcon;
  group: string;
  hotkey?: string;
}

export const TOOL_DEFS: ToolDef[] = [
  { id: "cursor", label: "Cursor", icon: MousePointer2, group: "Cursor" },
  { id: "trend", label: "Trend line", icon: TrendingUp, group: "Lines", hotkey: "Alt+T" },
  { id: "ray", label: "Ray", icon: MoveUpRight, group: "Lines" },
  { id: "hline", label: "Horizontal line", icon: Minus, group: "Lines", hotkey: "Alt+H" },
  { id: "vline", label: "Vertical line", icon: SeparatorVertical, group: "Lines", hotkey: "Alt+V" },
  { id: "arrow", label: "Arrow", icon: ArrowUpRight, group: "Lines", hotkey: "Alt+A" },
  { id: "rect", label: "Rectangle", icon: Square, group: "Shapes", hotkey: "Alt+R" },
  { id: "ellipse", label: "Ellipse", icon: Circle, group: "Shapes", hotkey: "Alt+E" },
  { id: "fib", label: "Fib retracement", icon: AlignJustify, group: "Analysis", hotkey: "Alt+F" },
  { id: "measure", label: "Measure", icon: Ruler, group: "Analysis", hotkey: "Alt+M" },
  { id: "long", label: "Long position", icon: SquareArrowUp, group: "Positions", hotkey: "Alt+L" },
  { id: "short", label: "Short position", icon: SquareArrowDown, group: "Positions", hotkey: "Alt+O" },
  { id: "text", label: "Text note", icon: Type, group: "Annotation", hotkey: "Alt+X" },
];

export const TOOL_GROUPS = ["Lines", "Shapes", "Analysis", "Positions", "Annotation"];

export const toolDef = (id: Tool) => TOOL_DEFS.find((t) => t.id === id);

export const DEFAULT_FAV_TOOLS: Tool[] = ["trend", "hline", "long", "short", "fib"];
