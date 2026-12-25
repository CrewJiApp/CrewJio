"""Build shared/roster-codes.json from the airline's roster code PDF (text extracted with pdftotext -layout)."""
import json, re, sys

src, out = sys.argv[1], sys.argv[2]
lines = open(src, encoding="utf-8", errors="ignore").read().replace("Â", "").splitlines()

codes, order = {}, []
for l in lines:
    m = re.match(r"^\s*([A-Z0-9]{2,10})\s+(.+?)\s*$", l)
    if not m or m.group(1) == "Code":
        continue
    code, desc = m.group(1), re.sub(r"\s+", " ", m.group(2))
    if code not in codes:
        codes[code] = desc
        order.append(code)

def idx(c): return order.index(c)
misc_start, leave_start = idx("5F99"), idx("AALV")

OFF = {"ATDO", "OFFD", "BOFF", "OFF", "LV99", "OD99", "RQ91", "RQ99", "RQPR", "RX99", "DILP", "SOFF", "VL99",
       "CQ99", "FF99", "GF99", "NDCP", "NDFC", "QF99", "RF99", "MM99", "WK99", "EXDO", "RST"}
PART_OFF = {"OFFA": "Off morning (until 12:00)", "OFFP": "Off afternoon (from 12:01)"}
NS = {"NTSV", "NR99"}
LAYOVER = {"LO", "MCLO"}
RESERVE = {"RD"}
# Private: friends only ever see "Unavailable" for these
SENSITIVE_WORDS = ["MEDICAL", "MEDICAL", "SUSPENSION", "INTERVIEW", "WRITTEN TEST", "MISSES FLT", "RESIGNATION",
                   "QURANTINE", "QUARANTINE", "SWAB", "STEPPED DOWN", "GROUNDED", "NO PAY", "NPL", "MATERNITY",
                   "MATNITY", "CHILDCARE", "ADOPTION", "COMPASSIONATE", "MATRIMONIAL", "PARENT CARE", "CONTRACT RENEWAL",
                   "PCT TEST", "MED LEAVE", "UNION"]

def classify(code, desc, i):
    d = desc.upper()
    if code in LAYOVER:
        return "layover", "Away (layover)", True, False
    if code in NS:
        return "national_service", "Away", True, False
    if code in PART_OFF:
        return "part_off", PART_OFF[code], False, False
    if code in OFF:
        return "off", "Off", False, False
    if code in RESERVE:
        return "reserve", "Reserve", True, False
    if any(w in d for w in SENSITIVE_WORDS) or code in {"MC", "MH", "MB", "MB01", "MB02", "SDFP", "HQO", "SHN", "LOA"}:
        return "private", "Unavailable", True, False
    if i >= leave_start:
        return "leave", "Away", True, False
    if i < idx("STBY") + 1 or code.startswith(("SS", "SN", "STAB")):
        return "standby", "Standby", True, True
    if i >= misc_start:
        return "busy", "Busy", True, False
    return "training", "Training", True, True

result = {}
for i, code in enumerate(order):
    cat, friends, blocks, swappable = classify(code, codes[code], i)
    result[code] = {"description": codes[code], "category": cat, "friendsSee": friends,
                    "blocksMatching": blocks, "swappable": swappable}

# Duty values that appear on the roster but not in the code list
result["FLY"] = {"description": "Flying duty (flight number + sector on the same row)", "category": "flight",
                 "friendsSee": "Flying", "blocksMatching": True, "swappable": True}

# Codes seen on real rosters that are missing from the PDF (description, category, friends see, blocks, swappable)
EXTRA = {
    "787C": ("STC-B787 SVC TRG-TOKEN 0845-1730H", "training", "Training", True, True),
    "R737": ("B737 TYPE RECENCY TEST 0830-1000H", "training", "Training", True, True),
    "TVL": ("TRAVEL", "busy", "Busy", True, False),
    # Scoot roster codes (from a Scoot Personal Crew Schedule Report).
    "DS24": ("CABIN CREW STANDBY AT PLANNED 24 HRS 0000-2359H", "standby", "Standby", True, True),
    "OOFF": ("OVERSEA OFF", "layover", "Away (layover)", True, False),
    "OFFU": ("24 HOURS NON-ANR OFF DAY", "off", "Off", False, False),
    # Flight deck (pilot) roster codes: a Crew Roster Report (December 2026) and the airline's flight deck code list.
    "LOFF": ("LOOSE OFF (DAY OFF)", "off", "Off", False, False),
    "FDO": ("FIXED DAY OFF", "off", "Off", False, False),
    "OFFNF": ("OFF NO FLY", "off", "Off", False, False),
    "EBT1D1": ("EBT 1 - DAY 1 (EVIDENCE BASED TRAINING)", "training", "Training", True, True),
    "GPML": ("Government Paid Maternity Leave", "private", "Unavailable", True, False),
}
for code, (desc, cat, friends, blocks, swappable) in EXTRA.items():
    result[code] = {"description": desc, "category": cat, "friendsSee": friends,
                    "blocksMatching": blocks, "swappable": swappable}

meta = {"source": "CM_ROSTER_CODES_24JUN21.pdf", "count": len(result),
        "categories": sorted({v["category"] for v in result.values()}),
        "notes": ["Unknown codes must be flagged 'needs a look' in import, never guessed.",
                  "category 'private' (medical, suspension, interviews, tests, family leave) is never shown to friends: they see 'Unavailable'.",
                  "national_service, leave and private always block matching (untouchable)."]}
json.dump({"meta": meta, "codes": result}, open(out, "w"), indent=1, ensure_ascii=False)
from collections import Counter
print(meta["count"], Counter(v["category"] for v in result.values()))
