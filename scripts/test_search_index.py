import importlib.util
import json
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "search_index", Path(__file__).with_name("build-search-index.py")
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class SearchIndexTests(unittest.TestCase):
    def test_sections_and_formulas(self):
        parser = module.PageParser("subjects/example.html")
        parser.feed(r"""
          <title>Расчёт — СтройМетодичка</title><body>
          <header><h2>Навигация</h2></header>
          <main><h1>Балка</h1><p>Описание</p>
          <h2 id="stress">Напряжения</h2>
          <p>$$\sigma = \frac{M}{W_x}$$</p>
          <!-- Удалённая формула -->
          <span class="step-title">Прогиб</span><p>Жёсткость</p>
          <script>secret()</script></main></body>
        """)
        parser.flush()
        self.assertEqual(len(parser.sections), 3)
        self.assertEqual(parser.sections[0]["url"], "subjects/example.html#site-search-section-0")
        self.assertEqual(parser.sections[1]["url"], "subjects/example.html#stress")
        self.assertIn(r"\sigma = \frac{M}{W_x}", parser.sections[1]["text"])
        self.assertEqual(parser.sections[2]["heading"], "Прогиб")
        self.assertEqual(parser.sections[2]["url"], "subjects/example.html#site-search-section-2")
        text = str(parser.sections)
        for excluded in ("Навигация", "Удалённая", "secret"):
            self.assertNotIn(excluded, text)

    def test_committed_index_is_current(self):
        expected = []
        paths = [module.ROOT / "index.html", *sorted((module.ROOT / "subjects").rglob("*.html"))]
        for path in paths:
            parser = module.PageParser(path.relative_to(module.ROOT).as_posix())
            parser.feed(path.read_text())
            parser.flush()
            expected.extend(parser.sections)
        source = (module.ROOT / "js/search-index.js").read_text()
        actual = json.loads(source.removeprefix("window.siteSearchIndex = ").removesuffix(";\n"))
        self.assertEqual(actual, expected, "Обновите индекс: python3 scripts/build-search-index.py")
        self.assertEqual(len({entry["url"].split("#")[0] for entry in actual}), len(paths))


if __name__ == "__main__":
    unittest.main()
