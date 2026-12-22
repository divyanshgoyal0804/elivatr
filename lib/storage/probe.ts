import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * ffprobe binary resolution: $FFPROBE_PATH, else the `@ffprobe-installer/ffprobe` platform binary
 * (an optionalDependency: only the current platform's binary is installed), else `ffprobe` on PATH.
 */
async function ffprobePath(): Promise<string> {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = (await import("@ffprobe-installer/ffprobe")) as { path?: string; default?: { path?: string } };
    const p = mod.path ?? mod.default?.path;
    if (p) return p;
  } catch {
    /* fall through */
  }
  return "ffprobe";
}

export interface VideoInfo {
  width: number;
  height: number;
  duration: number;
  formatName: string;
  videoCodec: string;
}

/** `source` is a (short-lived, never persisted) presigned GET URL: ffprobe fetches only the ranges it needs. */
export async function probeVideo(source: string): Promise<VideoInfo> {
  const { stdout } = await run(await ffprobePath(), ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", source], {
    timeout: 60_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const j = JSON.parse(stdout) as { streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string }>; format?: { format_name?: string; duration?: string } };
  const v = j.streams?.find((s) => s.codec_type === "video" && s.width && s.height);
  if (!v) throw new Error("no video stream");
  const duration = Number(j.format?.duration ?? v.duration ?? 0);
  return { width: v.width!, height: v.height!, duration: Number.isFinite(duration) ? duration : 0, formatName: j.format?.format_name ?? "", videoCodec: v.codec_name ?? "" };
}

export function containerMatches(mime: string, formatName: string): boolean {
  const f = formatName.split(",");
  if (mime === "video/mp4") return f.includes("mp4") || f.includes("mov");
  if (mime === "video/webm") return f.includes("webm") || f.includes("matroska");
  return false;
}
