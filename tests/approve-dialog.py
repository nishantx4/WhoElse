"""Click the native Allow button in the disposable Xvfb test profile."""
import csv
import io
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

capture = Path(sys.argv[1])
for attempt in range(8):
    subprocess.run(["import", "-window", "root", str(capture)], check=True)
    result = subprocess.run(["tesseract", str(capture), "stdout", "--psm", "11", "tsv"],
                            capture_output=True, text=True, check=True)
    lines = defaultdict(list)
    for row in csv.DictReader(io.StringIO(result.stdout), delimiter="\t"):
        if row.get("text", "").strip():
            lines[tuple(row[k] for k in ("block_num", "par_num", "line_num"))].append(row)
    for words in lines.values():
        if len(words) == 1 and words[0]["text"].strip().lower() == "allow":
            row = words[0]
            x = int(row["left"]) + int(row["width"]) // 2
            y = int(row["top"]) + int(row["height"]) // 2
            subprocess.run(["xdotool", "mousemove", str(x), str(y), "click", "1"], check=True)
            print("Approved the native Allow button")
            sys.exit(0)
    time.sleep(0.6)
raise SystemExit("Could not identify the native Allow button")
