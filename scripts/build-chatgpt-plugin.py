#!/usr/bin/env python3
"""Build a private ChatGPT plugin ZIP for a user-supplied Hearth instance."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = "https://agent-plugins.org/schemas/1.0.0/"
SOURCE = ROOT / "plugins" / "hearth"

def build(url, output):
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or not parsed.hostname
            or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path != "/api/mcp"):
        raise ValueError("Provide an HTTPS Hearth URL ending in /api/mcp, without credentials, query or fragment.")
    version = json.loads((SOURCE / ".codex-plugin/plugin.json").read_text())["version"]
    manifest = {
        "$schema": SCHEMA + "plugin.schema.json",
        "name": "hearth",
        "version": version,
        "description": "Ingredient-efficient household meal planning with Hearth.",
        "author": {"name": "Elliott Pogue"},
        "repository": "https://github.com/epogue/hearth-plugin",
        "extensions": {"com.openai": {"interface": {
            "displayName": "Hearth",
            "shortDescription": "Household meal planning",
            "longDescription": "Plan meals from kitchen inventory, recipes, meal kits and household preferences.",
            "developerName": "Elliott Pogue",
            "category": "Productivity",
            "capabilities": [],
            "defaultPrompt": "Help plan my week of meals using Hearth."
        }}}
    }
    mcp = {
        "$schema": SCHEMA + "mcp.schema.json",
        "mcpServers": {"hearth": {
            "type": "streamable-http",
            "url": url,
            "extensions": {"com.openai": {"auth": {
                "type": "oauth", "client": {"mode": "dcr"}
            }}}
        }}
    }
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        archive.writestr("plugin.json", json.dumps(manifest, indent=2) + "\n")
        archive.writestr("mcp.json", json.dumps(mcp, indent=2) + "\n")
        for skill_file in sorted((SOURCE / "skills").rglob("*")):
            if skill_file.is_file() and not skill_file.is_symlink():
                archive.write(skill_file, skill_file.relative_to(SOURCE).as_posix())

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Your HTTPS Hearth /api/mcp endpoint")
    parser.add_argument("--output", type=Path, default=Path("dist/hearth-chatgpt.zip"))
    args = parser.parse_args()
    try:
        build(args.url, args.output)
    except ValueError as error:
        parser.error(str(error))
    print(args.output)

if __name__ == "__main__":
    main()
