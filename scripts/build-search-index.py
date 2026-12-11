#!/usr/bin/env python3
"""Rebuild the static search index: python3 scripts/build-search-index.py."""
import json
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class PageParser(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.path = path
        self.title = []
        self.in_title = False
        self.in_body = False
        self.skip = []
        self.heading_tag = None
        self.heading_text = []
        self.heading = ""
        self.anchor = ""
        self.parts = []
        self.sections = []
        self.number = 0

    def flush(self):
        text = " ".join(" ".join(self.parts).split())
        if text:
            self.sections.append({
                "url": self.path + ("#" + self.anchor if self.anchor else ""),
                "title": " ".join(self.title).split(" — ")[0],
                "heading": self.heading,
                "text": text,
            })
        self.parts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self.in_title = True
        if tag == "body":
            self.in_body = True
        if tag in ("script", "style", "header", "footer", "nav"):
            self.skip.append(tag)
        if not self.in_body or self.skip:
            return
        is_heading = tag in ("h1", "h2", "h3", "h4") or (
            "step-title" in attrs.get("class", "").split()
        )
        if is_heading:
            self.flush()
            self.heading_tag = tag
            self.heading_text = []
            self.anchor = attrs.get("id") or f"site-search-section-{self.number}"
            self.number += 1
        if tag == "img" and attrs.get("alt"):
            self.parts.append(attrs["alt"])
        if attrs.get("data-tip"):
            self.parts.append(attrs["data-tip"])

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        if self.skip:
            if tag == self.skip[-1]:
                self.skip.pop()
            return
        if tag == self.heading_tag:
            self.heading = " ".join(" ".join(self.heading_text).split())
            self.heading_tag = None
        if tag == "body":
            self.in_body = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)
        if self.in_body and not self.skip:
            self.parts.append(data)
            if self.heading_tag:
                self.heading_text.append(data)


def build():
    sections = []
    paths = [ROOT / "index.html", *sorted((ROOT / "subjects").rglob("*.html"))]
    for path in paths:
        parser = PageParser(path.relative_to(ROOT).as_posix())
        parser.feed(path.read_text())
        parser.flush()
        sections.extend(parser.sections)
    target = ROOT / "js" / "search-index.js"
    target.write_text("window.siteSearchIndex = " +
                      json.dumps(sections, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"Indexed {len(paths)} pages, {len(sections)} sections → {target.relative_to(ROOT)}")


if __name__ == "__main__":
    build()
