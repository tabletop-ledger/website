"""Run Node tests and publish only case identities, timing and outcomes."""
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET


def normalize(raw, output):
    # Node 26 emits top-level testcases with classname="test" for flat files.
    root = ET.Element("testsuites")
    suites = {}
    identities = set()
    for source in ET.parse(raw).iter("testcase"):
        file = Path(source.attrib["file"]).resolve().relative_to(Path.cwd())
        group = "website." + file.name.removesuffix(".mjs").removesuffix(".test")
        if group not in suites:
            suites[group] = ET.SubElement(root, "testsuite", name=group)
        name = source.attrib["name"]
        duration = source.attrib["time"]
        if not math.isfinite(float(duration)) or float(duration) < 0:
            raise ValueError("Invalid case duration")
        if (group, name) in identities:
            raise ValueError("Duplicate test identity")
        identities.add((group, name))
        case = ET.SubElement(suites[group], "testcase", name=name,
                             classname=group, file=str(file), time=duration)
        # Assertion diffs and exception messages can include request bodies.
        for child in source:
            if child.tag in ("failure", "error", "skipped"):
                ET.SubElement(case, child.tag, message=child.tag)
            else:
                raise ValueError("Unexpected Node JUnit case element")

    if not identities:
        raise ValueError("No JUnit cases reported")
    for suite in root:
        suite.set("tests", str(len(suite)))
        suite.set("time", format(sum(float(c.attrib["time"]) for c in suite), ".6f"))
        for tag, attr in (("failure", "failures"), ("error", "errors"), ("skipped", "skipped")):
            suite.set(attr, str(len(suite.findall("testcase/" + tag))))
    ET.indent(root)
    ET.ElementTree(root).write(output, encoding="utf-8", xml_declaration=True)


def main(filename, *files):
    output = Path("test-results") / filename
    output.parent.mkdir(exist_ok=True)
    output.unlink(missing_ok=True)
    if not files:
        raise ValueError("Expected test files")
    with tempfile.TemporaryDirectory() as directory:
        raw = Path(directory) / "node.xml"
        result = subprocess.run([
            "node", "--test", "--test-reporter=spec", "--test-reporter-destination=stdout",
            "--test-reporter=junit", f"--test-reporter-destination={raw}", *files
        ])
        normalize(raw, output)
        return result.returncode


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
