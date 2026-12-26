"""Calibration & validation comparison script (V3.1-only vs ensemble).

Requires an approved labeled validation dataset directory passed via --val-dir.
Never uses locked test or reserve data. Never fabricates metrics.
"""

import argparse
import json
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--val-dir", default="", help="Approved labeled validation dataset directory")
    args = parser.parse_args()
    if not args.val_dir:
        report = {
            "status": "BLOCKED",
            "reason": "No approved labeled validation dataset (--val-dir) was provided.",
            "decision": "Retain V3.1-only authoritative final predictions until validation evidence exists.",
        }
        print(json.dumps(report, indent=2))
        return 0
    print(json.dumps({"status": "NOT_IMPLEMENTED_FOR_CUSTOM_LAYOUT", "val_dir": args.val_dir}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
