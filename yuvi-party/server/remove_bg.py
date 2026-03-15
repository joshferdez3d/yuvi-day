#!/usr/bin/env python3
"""
Post-process a video to remove background and output WebM with alpha transparency.

Usage: python3 remove_bg.py <input.mp4> <output.webm>

Pipeline:
  1. Extract frames from input video using ffmpeg
  2. Remove background from each frame using rembg
  3. Re-encode as WebM VP9 with alpha channel using ffmpeg
"""

import sys
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

def main():
    if len(sys.argv) < 3:
        print("Usage: python3 remove_bg.py <input.mp4> <output.webm>", file=sys.stderr)
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2]

    if not os.path.exists(input_path):
        print(f"Error: Input file not found: {input_path}", file=sys.stderr)
        sys.exit(1)

    # Create temp directory for frames
    tmp_dir = tempfile.mkdtemp(prefix="rembg_")
    frames_dir = os.path.join(tmp_dir, "frames")
    clean_dir = os.path.join(tmp_dir, "clean")
    os.makedirs(frames_dir)
    os.makedirs(clean_dir)

    try:
        # Step 1: Extract frames
        print("[rembg] Extracting frames from video...", flush=True)
        result = subprocess.run([
            "ffmpeg", "-y", "-i", input_path,
            "-vf", "fps=24",
            os.path.join(frames_dir, "frame_%04d.png")
        ], capture_output=True, text=True)

        if result.returncode != 0:
            print(f"[rembg] ffmpeg extract error: {result.stderr}", file=sys.stderr)
            sys.exit(1)

        frame_files = sorted(Path(frames_dir).glob("frame_*.png"))
        total = len(frame_files)
        print(f"[rembg] Extracted {total} frames", flush=True)

        if total == 0:
            print("[rembg] No frames extracted!", file=sys.stderr)
            sys.exit(1)

        # Step 2: Remove background from each frame
        print("[rembg] Removing backgrounds...", flush=True)
        from rembg import remove, new_session
        from PIL import Image
        import io

        # Create session once for efficiency (reuses the model)
        session = new_session("u2net")

        for i, frame_path in enumerate(frame_files):
            if (i + 1) % 10 == 0 or i == 0:
                print(f"[rembg] Processing frame {i + 1}/{total}...", flush=True)

            with open(frame_path, "rb") as f:
                input_data = f.read()

            output_data = remove(
                input_data,
                session=session,
                alpha_matting=True,
                alpha_matting_foreground_threshold=240,
                alpha_matting_background_threshold=10,
            )

            output_file = os.path.join(clean_dir, frame_path.name)
            with open(output_file, "wb") as f:
                f.write(output_data)

        print(f"[rembg] All {total} frames processed", flush=True)

        # Step 3: Re-encode as WebM with VP9 alpha
        print("[rembg] Encoding WebM with alpha transparency...", flush=True)
        result = subprocess.run([
            "ffmpeg", "-y",
            "-framerate", "24",
            "-i", os.path.join(clean_dir, "frame_%04d.png"),
            "-c:v", "libvpx-vp9",
            "-pix_fmt", "yuva420p",
            "-b:v", "2M",
            "-auto-alt-ref", "0",
            "-an",
            output_path
        ], capture_output=True, text=True)

        if result.returncode != 0:
            print(f"[rembg] ffmpeg encode error: {result.stderr}", file=sys.stderr)
            sys.exit(1)

        file_size = os.path.getsize(output_path) / 1024
        print(f"[rembg] Done! Output: {output_path} ({file_size:.1f}KB)", flush=True)

    finally:
        # Clean up temp files
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
