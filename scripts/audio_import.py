#!/usr/bin/env python3
"""Import generated audio into the site.

    python3 scripts/audio_import.py <zip-or-folder>

Expects the tree produced by the audio request (audio/<day-id>/<item>-n.wav, -s.wav,
<day-id>-vocab.wav). Converts everything to mono 24 kHz mp3 under the same paths.
If a slow clip is missing it is derived from the normal one at 0.8x, so a day is
never left without a shadowing record.
"""
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def convert(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-i", src,
        "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-b:a", "64k", dst,
    ], check=True)


def slow_from(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-i", src,
        "-filter:a", "atempo=0.8",
        "-ac", "1", "-ar", "24000", "-codec:a", "libmp3lame", "-b:a", "64k", dst,
    ], check=True)


def main():
    if len(sys.argv) < 2:
        raise SystemExit("usage: audio_import.py <zip-or-folder>")
    src = sys.argv[1]
    tmp = tempfile.mkdtemp()
    if zipfile.is_zipfile(src):
        with zipfile.ZipFile(src) as z:
            z.extractall(tmp)
    else:
        shutil.copytree(src, tmp, dirs_exist_ok=True)

    wavs = []
    for base, _, names in os.walk(tmp):
        for n in names:
            if n.lower().endswith(".wav"):
                wavs.append(os.path.join(base, n))
    if not wavs:
        raise SystemExit("no wav files found in " + src)

    made = 0
    for w in sorted(wavs):
        rel = os.path.relpath(w, tmp).replace(os.sep, "/")
        if rel.startswith("audio/"):
            rel = rel[len("audio/"):]
        rel = "audio/" + rel
        dst = os.path.join(REPO, os.path.splitext(rel)[0] + ".mp3")
        convert(w, dst)
        made += 1

    # derive missing slow clips
    derived = 0
    for base, _, names in os.walk(os.path.join(REPO, "audio")):
        for n in names:
            if not n.endswith("-n.mp3"):
                continue
            slow = os.path.join(base, n[:-6] + "-s.mp3")
            if not os.path.exists(slow):
                slow_from(os.path.join(base, n), slow)
                derived += 1

    print("converted %d clips, derived %d slow clips" % (made, derived))


if __name__ == "__main__":
    main()
